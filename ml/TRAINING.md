# Visuelles Produktgruppenmodell nachtrainieren

`train_product_model.py` erstellt aus **bestätigten** Bildkategorien ein TFLite-Kandidatenmodell. Die Kategorie muss pro Bild korrekt gesetzt sein; automatische Modellvorhersagen dürfen nicht ungeprüft als Lernlabel verwendet werden.

Das Modell unterscheidet weiterhin nur die vier groben Gruppen aus `labels.json`: Pflege/Kosmetik, Lebensmittel/Snacks, Wasch-/Reinigungsmittel und Tierfutter. Es erkennt keine konkrete Marke oder Artikelnummer.

## Daten vorbereiten

Es gibt zwei Eingabeformen:

1. **App-Export:** In der App als Teamleitung „Lernbeispiele exportieren (JSON)“ wählen. Der Export muss bestätigte Einträge im Feld `legacyCategories` mit `correctLabel` und `photo` oder `image` enthalten.
2. **Ordner:** Bilder in je einen Ordner mit exakt einem Namen aus `labels.json` legen. Mehrere Ansichten eines Artikels mit gleichem Dateipräfix benennen, z. B. `8712345678901__front.jpg` und `8712345678901__back.jpg`. So gelangen Ansichten desselben Artikels gemeinsam in Trainings- oder Prüfungsdaten.

Mindestens 30 unterschiedliche Bilder pro Gruppe sind erforderlich; empfohlen sind deutlich mehr und verschiedene Artikel, Blickwinkel und Lichtverhältnisse. Dieselben oder fast identischen Produktansichten in Trainings- und Prüfdaten können die gemessene Qualität künstlich erhöhen.

## Training

In einer Python-Umgebung mit TensorFlow 2.16.1, NumPy und Pillow:

```bash
python -m pip install -r ml/requirements-training.txt
python ml/train_product_model.py /pfad/zum/Team-Vacha-Lernbeispiele.json
```

Oder mit einem gelabelten Ordner:

```bash
python ml/train_product_model.py /pfad/zum/Bilderordner
```

Das Skript trainiert einen MobileNetV2-Klassifikator, hält Produktgruppen beim 80/20-Split zusammen und schreibt ein Kandidatenmodell samt Prüfbericht nach `ml/training-output/`. Das bestehende App-Modell bleibt dabei unverändert. Zur Übernahme muss die Prüfung mindestens 75 % Gesamtgenauigkeit und mindestens 50 % pro Gruppe ausweisen:

Die Fotos und Exporte bleiben lokal. `ml/data/`, `ml/training-output/` und die App-Exportdateien sind in `.gitignore` eingetragen und gehören nicht in das öffentliche App-Repository.

```bash
python ml/train_product_model.py /pfad/zum/Bilderordner --promote
```

Bei zu wenigen Beispielen oder schlechter Prüfquote wird kein Modell übernommen. Das ImageNet-Grundmodell wird beim ersten Training von TensorFlow geladen; danach kann der Trainingslauf Internetzugang benötigen.

## Betriebsgrenze

Der tägliche Apps-Script-Lernlauf aktualisiert Produkttext- und MHD-OCR-Daten. Er kann dieses Python/TensorFlow-Training nicht ausführen. Für unbeaufsichtigtes tägliches Nachtrainieren braucht es zusätzlich einen privaten Rechenlauf, der den privaten Foto-Lernbestand sicher abruft und das geprüfte Modell anschließend an die App ausliefert. Bis dieser Rechenlauf angebunden ist, bleibt der Trainingsschritt ein ausdrücklich gestarteter Lauf; das Modell wird nicht stillschweigend ersetzt.
