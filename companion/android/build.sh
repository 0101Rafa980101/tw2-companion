#!/bin/bash
# Cria o APK sem o Android Studio: bash android/build.sh <pasta das ferramentas> <chave.p12> <ficheiro da palavra-passe> <saida.apk>
# Ferramentas (Maven do Google e Maven Central): aapt2 8.7.3, apksig 8.7.3, r8 8.7.18 e org.robolectric:android-all 14, com os nomes aapt2.exe, apksig.jar, r8.jar e android.jar.
set -e
L=$1; KEY=$2; PASS=$3; OUT=$4; A=$(cygpath -m "$(cd "$(dirname "$0")" && pwd)"); W=$(cygpath -m "$(mktemp -d)"); J="/c/Program Files/Java/jdk-11.0.12/bin"
"$L/aapt2.exe" compile --dir "$A/res" -o "$W/res.zip"
"$L/aapt2.exe" link -I "$L/android.jar" --manifest "$A/AndroidManifest.xml" -o "$W/base.apk" "$W/res.zip"
# As classes do Android 14 são do Java 17. Para compilar com o JDK 11 basta mudar o número da versão: só servem de referência.
[ -f "$L/android-ref.jar" ] || python -c "
import sys,zipfile
i=zipfile.ZipFile(sys.argv[1]); o=zipfile.ZipFile(sys.argv[2],'w')
for n in i.namelist():
    if n.endswith('.class') and n.startswith(('android/','java/','javax/','org/')):
        b=bytearray(i.read(n)); b[6:8]=b'\\0\\x34'; o.writestr(n,bytes(b))
o.close()" "$L/android.jar" "$L/android-ref.jar"
"$J/javac" -encoding UTF-8 --release 8 -classpath "$L/android-ref.jar" -d "$W/classes" "$A/java/app/tw2companion/MainActivity.java"
"$J/java" -cp "$L/r8.jar" com.android.tools.r8.D8 --release --min-api 26 --lib "$L/android.jar" --output "$W" "$W"/classes/app/tw2companion/*.class
python -c "import sys,zipfile; z=zipfile.ZipFile(sys.argv[1],'a',zipfile.ZIP_DEFLATED); z.write(sys.argv[2],'classes.dex'); z.close()" "$W/base.apk" "$W/classes.dex"
"$J/java" -cp "$L/apksig.jar" "$A/tools/Sign.java" "$W/base.apk" "$OUT" "$KEY" "$PASS"
rm -rf "$W"
