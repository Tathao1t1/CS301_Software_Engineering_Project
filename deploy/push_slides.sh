#!/bin/bash
# Copy the rendered slide pages (slides/<course>/.pages/, D71) to the VM, where the app container
# reads them at /slides (see vm-startup.sh). Only the page images go, never the PDFs, the OCR text
# or the generator output. Run after `load` or `journey-load` renders new pages; the live content
# must then be exported and imported as usual, since items and journeys name these files.
set -euo pipefail
cd "$(dirname "$0")/.."

ZONE=asia-southeast1-b
VM=snowlearning-vm
ARCHIVE=$(mktemp -t slides).tgz
trap 'rm -f "$ARCHIVE"' EXIT

# Paths keep their <course>/.pages/... form, which is how items and journeys name them.
# COPYFILE_DISABLE and --no-xattrs keep macOS tar from adding ._ copies and file attributes.
(cd slides && find . -path '*/.pages/*' -name '*.jpg' -print0 \
  | COPYFILE_DISABLE=1 tar --no-xattrs --null -czf "$ARCHIVE" -T -)
echo "$(tar -tzf "$ARCHIVE" | wc -l | tr -d ' ') pages, $(du -h "$ARCHIVE" | cut -f1)"

gcloud compute scp "$ARCHIVE" "$VM:/tmp/slides.tgz" --zone="$ZONE"
# Replace the whole folder, so pages deleted here go away there too.
gcloud compute ssh "$VM" --zone="$ZONE" --command='set -e
  sudo rm -rf /var/lib/snowlearning/slides.new
  sudo mkdir -p /var/lib/snowlearning/slides.new
  sudo tar -xzf /tmp/slides.tgz -C /var/lib/snowlearning/slides.new
  sudo chmod -R a+rX /var/lib/snowlearning/slides.new
  sudo rm -rf /var/lib/snowlearning/slides
  sudo mv /var/lib/snowlearning/slides.new /var/lib/snowlearning/slides
  rm -f /tmp/slides.tgz
  echo "on the VM: $(sudo find /var/lib/snowlearning/slides -name "*.jpg" | wc -l) pages"'
