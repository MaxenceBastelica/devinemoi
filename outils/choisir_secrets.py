"""Choisit les mots secrets (data/secrets.txt) parmi les mots courants (data/mots.txt),
en ne gardant que des noms communs au singulier grâce à la base Lexique 3 (lexique.org).
À lancer après preparer_donnees.py. Usage : python choisir_secrets.py [chemin/Lexique383.tsv]"""
import csv, sys, urllib.request
from collections import defaultdict
from pathlib import Path

URL = "http://www.lexique.org/databases/Lexique383/Lexique383.tsv"
DATA = Path(__file__).resolve().parent.parent / "data"
NB_SECRETS = 4_000
FREQ_MIN = 3.0  # occurrences par million (films + livres) : écarte les mots trop pointus

def lire_lexique(chemin):
    if chemin:
        return open(chemin, encoding="utf-8")
    print("Téléchargement de Lexique 3…", flush=True)
    import io
    return io.TextIOWrapper(urllib.request.urlopen(URL), encoding="utf-8")

def main():
    freq_cat = defaultdict(lambda: defaultdict(float))  # mot -> catégorie -> fréquence
    nom_lemme = set()  # noms qui sont leur propre lemme (singulier)
    with lire_lexique(sys.argv[1] if len(sys.argv) > 1 else None) as f:
        for l in csv.DictReader(f, delimiter="\t", quoting=csv.QUOTE_NONE):
            mot, cat = l["ortho"], l["cgram"]
            fr = float(l["freqfilms2"] or 0) + float(l["freqlivres"] or 0)
            freq_cat[mot][cat] += fr
            if cat == "NOM" and l["lemme"] == mot and l["nombre"] != "p":
                nom_lemme.add(mot)

    mots = (DATA / "mots.txt").read_text(encoding="utf-8").split()
    secrets = []
    for m in mots:
        cats = freq_cat.get(m)
        if m not in nom_lemme or len(m) < 3 or "-" in m:
            continue
        # le mot doit être surtout employé comme nom (« permet », « notamment » sont exclus)
        if cats["NOM"] < FREQ_MIN or cats["NOM"] < 0.6 * sum(cats.values()):
            continue
        secrets.append(m)
        if len(secrets) >= NB_SECRETS:
            break
    (DATA / "secrets.txt").write_text("\n".join(secrets), encoding="utf-8", newline="\n")
    print(f"OK : {len(secrets)} secrets. Exemples : {', '.join(secrets[:12])} … {', '.join(secrets[-8:])}")

if __name__ == "__main__":
    main()
