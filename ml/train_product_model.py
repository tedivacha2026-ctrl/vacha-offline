#!/usr/bin/env python3
"""Train a replacement Team Vacha product-group TFLite model.

Input may be either:
  * the app's admin learning JSON export (legacyCategories with correctLabel and photo), or
  * a folder tree: DATASET/<label>/<group>__<view>.jpg. The group prefix keeps
    photos of one product together in the train/validation split.

The script writes a candidate model and report. It never replaces the live
model unless --promote is passed and the candidate meets the configured gates.
"""

from __future__ import annotations

import argparse
import base64
import hashlib
import io
import json
import os
import random
import re
import shutil
import sys
from collections import defaultdict
from pathlib import Path

LABELS = [
    "Beauty_PersonalCare",
    "Food_Snacks",
    "Household_Cleaning",
    "Pet_Food",
]
IMAGE_SIZE = (224, 224)
SEED = 20261202


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path, help="App-JSON-Export oder Klassenordner")
    parser.add_argument("--output", type=Path, default=Path("ml/training-output"))
    parser.add_argument("--min-per-class", type=int, default=30,
                        help="Mindestzahl unterschiedlicher Bilder je Kategorie")
    parser.add_argument("--min-validation-accuracy", type=float, default=0.75)
    parser.add_argument("--promote", action="store_true",
                        help="Kandidat bei bestandenen Qualitätsgrenzen in ml/ übernehmen")
    return parser.parse_args()


def image_bytes(value: str) -> bytes:
    if not isinstance(value, str):
        raise ValueError("Bild fehlt")
    match = re.fullmatch(r"data:image/(?:jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=]+)", value)
    if match:
        return base64.b64decode(match.group(1), validate=True)
    raise ValueError("Erwartet wird ein base64 data:image/* Bild aus dem App-Export")


def app_export_rows(path: Path):
    raw = json.loads(path.read_text(encoding="utf-8"))
    rows = raw.get("legacyCategories", []) if isinstance(raw, dict) else []
    for row in rows:
        if not isinstance(row, dict):
            continue
        yield row.get("correctLabel"), row.get("photo") or row.get("image"), row.get("barcode") or row.get("name") or ""


def folder_rows(path: Path):
    for label_dir in sorted(p for p in path.iterdir() if p.is_dir()):
        for image in sorted(label_dir.rglob("*")):
            if not image.is_file() or image.suffix.lower() not in {".jpg", ".jpeg", ".png", ".webp"}:
                continue
            # Naming photos as SKU__front.jpg / SKU__back.jpg keeps each SKU
            # entirely on one side of the validation split.
            group = image.stem.split("__", 1)[0]
            yield label_dir.name, image.read_bytes(), group


def collect(source: Path):
    rows = app_export_rows(source) if source.is_file() else folder_rows(source)
    found = {label: {} for label in LABELS}
    rejected = 0
    for label, blob, group in rows:
        if label not in found:
            rejected += 1
            continue
        try:
            data = image_bytes(blob) if isinstance(blob, str) else blob
            digest = hashlib.sha256(data).hexdigest()
            # Ignore exact duplicate photos; preserve multiple views of a
            # product in its same train/validation group.
            found[label].setdefault(digest, (data, str(group or digest)))
        except Exception:
            rejected += 1
    return found, rejected


def decode_images(found, output: Path):
    try:
        import numpy as np
        from PIL import Image, ImageOps
    except ImportError as exc:
        raise RuntimeError("Installiere zuerst ml/requirements-training.txt") from exc

    x_train, y_train, x_val, y_val = [], [], [], []
    counts = {}
    for class_index, label in enumerate(LABELS):
        by_group = defaultdict(list)
        for digest, (data, group) in found[label].items():
            by_group[group].append((digest, data))
        groups = list(by_group)
        random.Random(SEED + class_index).shuffle(groups)
        if len(groups) < 2:
            counts[label] = {"images": len(found[label]), "groups": len(groups), "train": 0, "validation": 0}
            continue
        val_group_count = max(1, round(len(groups) * 0.2))
        val_groups = set(groups[:val_group_count])
        train_count = val_count = 0
        for group, items in by_group.items():
            for digest, data in items:
                try:
                    with Image.open(io.BytesIO(data)) as image:
                        image = ImageOps.exif_transpose(image).convert("RGB").resize(IMAGE_SIZE)
                        array = np.asarray(image, dtype=np.uint8)
                except Exception:
                    continue
                if group in val_groups:
                    x_val.append(array); y_val.append(class_index); val_count += 1
                else:
                    x_train.append(array); y_train.append(class_index); train_count += 1
        counts[label] = {"images": train_count + val_count, "groups": len(groups),
                         "train": train_count, "validation": val_count}
    return (np.asarray(x_train, dtype=np.uint8), np.asarray(y_train, dtype=np.int32),
            np.asarray(x_val, dtype=np.uint8), np.asarray(y_val, dtype=np.int32), counts)


def main() -> int:
    args = parse_args()
    if not args.source.exists():
        print(f"Datenquelle nicht gefunden: {args.source}", file=sys.stderr)
        return 2
    try:
        import numpy as np
        import tensorflow as tf
    except ImportError:
        print("TensorFlow und NumPy fehlen. Installiere ml/requirements-training.txt.", file=sys.stderr)
        return 2

    random.seed(SEED); np.random.seed(SEED); tf.random.set_seed(SEED)
    found, rejected = collect(args.source)
    x_train, y_train, x_val, y_val, counts = decode_images(found, args.output)
    insufficient = {name: data for name, data in counts.items()
                    if data["images"] < args.min_per_class or data["groups"] < 2}
    if insufficient or not len(x_train) or not len(x_val):
        report = {"status": "not-enough-labeled-images", "minimumPerClass": args.min_per_class,
                  "classes": counts, "rejectedOrUnknownLabel": rejected}
        args.output.mkdir(parents=True, exist_ok=True)
        (args.output / "training-report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
        print(json.dumps(report, ensure_ascii=False, indent=2))
        return 3

    # Keep the existing app's contract: float32 RGB 224x224 input in [0,255]
    # and four softmax outputs in the order of ml/labels.json.
    backbone = tf.keras.applications.MobileNetV2(
        input_shape=(*IMAGE_SIZE, 3), include_top=False, weights="imagenet")
    backbone.trainable = False
    inputs = tf.keras.Input(shape=(*IMAGE_SIZE, 3), dtype=tf.float32)
    x = tf.keras.applications.mobilenet_v2.preprocess_input(inputs)
    x = backbone(x, training=False)
    x = tf.keras.layers.GlobalAveragePooling2D()(x)
    x = tf.keras.layers.Dropout(0.25)(x)
    outputs = tf.keras.layers.Dense(len(LABELS), activation="softmax")(x)
    model = tf.keras.Model(inputs, outputs)
    model.compile(optimizer=tf.keras.optimizers.Adam(1e-3),
                  loss="sparse_categorical_crossentropy", metrics=["accuracy"])
    callbacks = [tf.keras.callbacks.EarlyStopping(monitor="val_accuracy", patience=4,
                                                   restore_best_weights=True)]
    model.fit(x_train, y_train, validation_data=(x_val, y_val), epochs=30,
              batch_size=16, callbacks=callbacks, verbose=2,
              class_weight={i: len(y_train) / (len(LABELS) * max(1, int((y_train == i).sum())))
                            for i in range(len(LABELS))})
    loss, accuracy = model.evaluate(x_val, y_val, verbose=0)
    probabilities = model.predict(x_val, verbose=0)
    predictions = probabilities.argmax(axis=1)
    per_class = {}
    for index, label in enumerate(LABELS):
        mask = y_val == index
        per_class[label] = float((predictions[mask] == index).mean()) if mask.any() else None

    args.output.mkdir(parents=True, exist_ok=True)
    candidate = args.output / "vacha-product-model.candidate.tflite"
    converter = tf.lite.TFLiteConverter.from_keras_model(model)
    converter.optimizations = [tf.lite.Optimize.DEFAULT]
    candidate.write_bytes(converter.convert())
    report = {"status": "candidate", "createdAt": __import__("datetime").datetime.now(__import__("datetime").timezone.utc).isoformat(),
              "labels": LABELS, "input": {"shape": [1, 224, 224, 3], "dtype": "float32", "range": [0, 255]},
              "classes": counts, "rejectedOrUnknownLabel": rejected,
              "validation": {"accuracy": float(accuracy), "loss": float(loss), "perClassAccuracy": per_class,
                             "samples": int(len(y_val))},
              "promoted": False, "threshold": args.min_validation_accuracy}
    passed = accuracy >= args.min_validation_accuracy and all(v is not None and v >= 0.5 for v in per_class.values())
    if args.promote and passed:
        destination = Path("ml/vacha-product-model.tflite")
        backup = destination.with_suffix(".tflite.previous")
        shutil.copy2(destination, backup)
        shutil.copy2(candidate, destination)
        report["promoted"] = True
        report["status"] = "promoted"
    elif args.promote:
        report["status"] = "quality-gate-failed"
    (args.output / "labels.json").write_text(json.dumps(LABELS, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    (args.output / "training-report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(report, ensure_ascii=False, indent=2))
    return 0 if passed else 4


if __name__ == "__main__":
    raise SystemExit(main())
