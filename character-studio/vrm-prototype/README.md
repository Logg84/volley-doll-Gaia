# Prototipo campione su base VRM (non usato dal gioco)

Rigenerare:

    curl -LO https://raw.githubusercontent.com/madjin/vrm-samples/e16eb187100149a315ad92c3c9968f1d5baa6c7d/vroid/beta/Victoria_Rubin.vrm
    pip install numpy pillow
    python3 dress.py Victoria_Rubin.vrm campione-vrm.glb
    (cd ../../volleydoll && NODE_PATH=$PWD/node_modules npx -y esbuild@0.25.0 ../character-studio/vrm-prototype/compare.ts --bundle --outfile=../character-studio/vrm-prototype/compare.js)
    node shot.cjs campione-vrm.glb renders/prototipo.png toon

`compare.ts` usa lo stesso `attachHeroModel` del gioco, quindi le pose sono quelle reali.
