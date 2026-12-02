# Lokale Produktgruppen-KI

Das Modell läuft lokal im Browser. Es schlägt grobe Produktgruppen vor und ersetzt keine Barcode- oder Artikeldatenbank. Preis und MHD müssen geprüft werden.

Der Trainingsablauf für ein vorsichtiges Nachtrainieren mit **bestätigten** Kategorien ist in [TRAINING.md](TRAINING.md) beschrieben. Der Trainer erzeugt zuerst nur ein geprüftes TFLite-Kandidatenmodell; er überschreibt die App-Version nicht ohne explizite Promotion.
