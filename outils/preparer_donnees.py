"""Génère data/mots.txt, data/vecteurs.bin et data/secrets.txt
à partir des vecteurs fastText français (Common Crawl).
Le fichier .vec est trié par fréquence : on ne lit que le début en streaming."""
import gzip, re, sys, urllib.request
from pathlib import Path
import numpy as np

URL = "https://dl.fbaipublicfiles.com/fasttext/vectors-crawl/cc.fr.300.vec.gz"
LIGNES_MAX = 2_000_000 # lignes lues dans le fichier source (tout le fichier)
NB_MOTS = 100_000      # mots courants (chargés au démarrage, servent au classement)
NB_RARES = 400_000     # mots rares (chargés en arrière-plan)
DIMS = 128             # dimensions après PCA
NB_SECRETS = 4_000

OUT = Path(__file__).resolve().parent.parent / "data"
MOT_OK = re.compile(r"^[a-zàâäçéèêëîïôöùûüÿœæ]+(?:-[a-zàâäçéèêëîïôöùûüÿœæ]+)?$")

STOP = set("""le la les un une des du de au aux et ou mais donc or ni car que qui quoi dont où ce cet cette ces
mon ma mes ton ta tes son sa ses notre nos votre vos leur leurs je tu il elle on nous vous ils elles me te se
lui moi toi eux en y ne pas plus moins très trop bien aussi avec sans pour par sur sous dans entre vers chez
avant après depuis pendant comme si quand alors tout tous toute toutes autre autres même mêmes quel quelle quels
quelles est sont était étaient être avoir ont avait fait faire peut peuvent sera seront été cela ceci celui celle
ceux celles voici voilà encore déjà toujours jamais ici là oui non rien chaque plusieurs certains certaines
lorsque puis ainsi cependant afin selon dont parce aujourd hui etc via""".split())

def mots_fasttext():
    print("Téléchargement en streaming…", flush=True)
    with urllib.request.urlopen(URL) as r, gzip.open(r, "rt", encoding="utf-8", newline="\n") as f:
        f.readline()
        for i, ligne in enumerate(f):
            if i >= LIGNES_MAX:
                break
            if i % 25_000 == 0:
                print(f"  {i} lignes", flush=True)
            mot, reste = ligne.split(" ", 1)
            yield mot, reste

def quantifier(X):
    """Chaque vecteur est mis à l'échelle de son propre maximum (le jeu renormalise au chargement)."""
    X = X / np.abs(X).max(axis=1, keepdims=True)
    return np.clip(np.round(X * 127), -127, 127).astype(np.int8)

def main():
    OUT.mkdir(exist_ok=True)
    mots, vecs, vus, propres = [], [], set(), set()
    rares, fichier_rares = [], None
    moyenne = Vt = None
    lot = []

    def vider_lot():
        if lot:
            quantifier((np.stack(lot) - moyenne) @ Vt[:DIMS].T).tofile(fichier_rares)
            lot.clear()

    for mot, reste in mots_fasttext():
        if mot[:1].isupper() and mot[1:].islower():
            mot = mot.lower()  # noms propres (Twitch, Paris…) gardés en minuscules
            if mot not in vus:
                propres.add(mot)
        if mot in vus or not MOT_OK.match(mot) or len(mot) < 2:
            continue
        vus.add(mot)
        v = np.array(reste.split(), dtype=np.float32)
        if moyenne is None:
            mots.append(mot)
            vecs.append(v)
            if len(mots) >= NB_MOTS:
                # Mots courants terminés : on calcule la PCA, puis on passe aux mots rares
                X = np.stack(vecs)
                vecs.clear()
                moyenne = X.mean(axis=0)
                X -= moyenne
                _, _, Vt = np.linalg.svd(X[:20000], full_matrices=False)
                quantifier(X @ Vt[:DIMS].T).tofile(OUT / "vecteurs.bin")
                del X
                fichier_rares = open(OUT / "vecteurs_rares.bin", "wb")
        else:
            rares.append(mot)
            lot.append(v)
            if len(lot) >= 10_000:
                vider_lot()
            if len(rares) >= NB_RARES:
                break
    vider_lot()
    fichier_rares.close()

    (OUT / "mots.txt").write_text("\n".join(mots), encoding="utf-8", newline="\n")
    (OUT / "mots_rares.txt").write_text("\n".join(rares), encoding="utf-8", newline="\n")

    # Mots secrets : fréquents mais pas trop, pas de mots-outils, peu de formes conjuguées
    fins_exclues = ("ait", "aient", "ais", "ions", "iez", "ez", "ons", "èrent", "erai", "eront", "ant")
    secrets = [m for m in mots[200:9000]
               if len(m) >= 4 and m not in STOP and m not in propres and "-" not in m
               and not m.endswith(fins_exclues) and not (m.endswith("s") and m[:-1] in vus)]
    (OUT / "secrets.txt").write_text("\n".join(secrets[:NB_SECRETS]), encoding="utf-8", newline="\n")
    print(f"OK : {len(mots)} mots courants + {len(rares)} rares, {DIMS} dims, "
          f"{len(secrets[:NB_SECRETS])} secrets")

if __name__ == "__main__":
    main()