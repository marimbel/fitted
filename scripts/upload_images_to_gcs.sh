#!/usr/bin/env bash
# upload_images_to_gcs.sh -- serve Inspiration photos from Cloud Storage
#
# Why: ~300 MB of photos inside the app make every `gcloud run deploy`
# upload and build slowly. A public Cloud Storage bucket serves them
# directly (with browser caching) and deploys only carry the code.
#
# Usage (from the repo root, after build_inspiration_photos.py):
#   BUCKET=fitted-images bash scripts/upload_images_to_gcs.sh
# then follow the three steps it prints.
set -euo pipefail
: "${BUCKET:?Set BUCKET, e.g. BUCKET=fitted-images}"
PROJECT="${PROJECT:-fitted-project2}"

# 1. Create the bucket once (ignore "already exists"), readable by anyone.
gcloud storage buckets create "gs://$BUCKET" --project "$PROJECT" --location us-central1 --uniform-bucket-level-access 2>/dev/null || true
gcloud storage buckets add-iam-policy-binding "gs://$BUCKET" --member=allUsers --role=roles/storage.objectViewer >/dev/null

# 2. Copy only the per-page photo folders (the card images stay in the app).
for dir in frontend/public/images/inspiration/*/; do
  page=$(basename "$dir")
  gcloud storage rsync -r --delete-unmatched-destination-objects \
    --cache-control="public, max-age=604800" "$dir" "gs://$BUCKET/inspiration/$page"
done

cat <<MSG

Uploaded. To switch the site over:
  1. INSPIRATION_IMAGE_BASE=https://storage.googleapis.com/$BUCKET/inspiration python3 scripts/build_inspiration_photos.py
  2. Keep the photos out of deploys -- create a .gcloudignore in the repo root containing:
       #!include:.gitignore
       frontend/public/images/inspiration/*/
  3. gcloud run deploy fitted --source . --region us-central1
MSG
