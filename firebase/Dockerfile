# Firebase Auth Emulator for local development (D62). Google sign-in works against it with
# fake accounts, so no real Firebase project is needed until deployment. The Auth emulator
# is pure Node; it does not need Java like the Firestore emulator.
FROM node:22.21.1-alpine

RUN npm install -g firebase-tools@15.35.0 && npm cache clean --force

WORKDIR /firebase
COPY firebase.json ./

EXPOSE 9099
# Accounts survive restarts (export on exit, import on start when an export exists), so a
# fake account keeps its UID and therefore its items. The export goes to a subfolder because
# firebase-tools replaces the export folder, which cannot be the volume mount point itself.
CMD ["sh", "-c", "if [ -f /data/export/firebase-export-metadata.json ]; then IMPORT=--import=/data/export; fi; exec firebase emulators:start --only auth --project ${FIREBASE_PROJECT_ID} $IMPORT --export-on-exit=/data/export"]
