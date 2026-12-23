# Deploying SnowLearning to Google Cloud

Live at **https://136-85-75-191.sslip.io** (since 2026-12-15).

One small VM runs the app and serves HTTPS; Cloud SQL holds the database. Sign-in stays in
the Firebase project `snowlearning-tt`. Everything else is in the course's shared project
`linhs-project-516407`, region `asia-southeast1` (Singapore), every resource named
`snowlearning-…`.

```
browser ──HTTPS──► VM snowlearning-vm (e2-small, Container-Optimized OS, fixed IP 136.85.75.191)
                    ├─ caddy  ports 80/443, Let's Encrypt certificate, forwards to app
                    └─ app    deploy/Dockerfile: FastAPI /api/... + built frontend at /
                                  │ TLS, server certificate verified
                                  ▼
                   Cloud SQL snowlearning-db (Postgres 17 + pgvector, db-f1-micro)
                   reachable only from the VM's IP, encrypted connections only
sign-in: Firebase Auth, project snowlearning-tt (the site's host name is an authorized domain)
grading: Gemini free tier, key from the unbilled project revision-platform (D65)
```

**Why a VM and not Cloud Run:** in the shared project the developer is an Editor, and an
Editor cannot make a Cloud Run service public or let it read Secret Manager (both need
`setIamPolicy`, which only Owners have). If a project Owner ever grants those, Cloud Run with
`deploy/Dockerfile` as is could replace the VM.

**Host name:** `sslip.io` is a free DNS service: `136-85-75-191.sslip.io` resolves to
`136.85.75.191`, which is enough for Let's Encrypt to issue a certificate. A real domain can
replace it later (point it at the IP, change `sl-host`, add it to Firebase's authorized
domains).

| File | What it is |
|---|---|
| `deploy/Dockerfile` | Production image: backend + `frontend/dist` (with the word clips), no Tesseract, no test tools, non-root user; runs migrations on start |
| `deploy/cloudbuild.yaml` | Cloud Build: build that Dockerfile and push it to Artifact Registry |
| `.gcloudignore` (repository root) | What `gcloud builds submit` uploads: never `slides/` or `.env` |
| `deploy/vm-startup.sh` | The VM's start-up script, run at every boot: starts the `app` and `caddy` containers |
| `deploy/push_slides.sh` | Copies the rendered slide pages (`slides/*/.pages/`, page images only, never the PDFs) to the VM's `/var/lib/snowlearning/slides`, mounted read-only into the app at `/slides` |
| `deploy/export_content.sh` | Writes `deploy/content.sql` (git-ignored): courses, topics, slide items, journeys; no learner data |

Private files on the developer's Mac, never in git: `~/.config/snowlearning/`
(`cloudsql-password`, `app.env`, `server-ca.pem`).

## Costs (from the professor's $500 credit)

| Resource | About |
|---|---|
| VM e2-small + 20 GB disk | $14 a month |
| Fixed IP while the VM runs | $3 a month |
| Cloud SQL db-f1-micro + 10 GB | $10 a month |
| Artifact Registry, Cloud Build, traffic | under $1 a month |

The VM and database cost money while they exist, used or not. To pause:
`gcloud compute instances stop snowlearning-vm --zone=asia-southeast1-b` (the disk and IP
still cost a little; Cloud SQL keeps charging unless it is stopped too, with
`gcloud sql instances patch snowlearning-db --activation-policy=NEVER`).

## Updating the app

```bash
cd frontend && npm run build && cd ..                     # needs frontend/.env.local; run word_audio.py first if words changed
gcloud builds submit --config deploy/cloudbuild.yaml      # build and push the image (~3 min)
gcloud compute ssh snowlearning-vm --zone=asia-southeast1-b \
  --command='sudo google_metadata_script_runner startup'  # pull it and restart the containers
curl https://136-85-75-191.sslip.io/api/health
```

Migrations run when the new container starts. The site is down for a few seconds while the
container is swapped. Restarting the VM (`gcloud compute instances reset …`) does the same,
in about a minute; for the first half-minute after the reboot the **old** container answers,
until the start-up script has pulled the new image. To check the new version is live, compare
the `/assets/index-….js` name in the live page with `frontend/dist/index.html`.

To change a setting (for example the Gemini key), edit `~/.config/snowlearning/app.env`, then:

```bash
gcloud compute instances add-metadata snowlearning-vm --zone=asia-southeast1-b \
  --metadata-from-file=sl-env=$HOME/.config/snowlearning/app.env
```

and restart the containers as above. Changing `deploy/vm-startup.sh` needs the same step with
`--metadata-from-file=startup-script=deploy/vm-startup.sh`.

### Slides (D71, D91)

The professors agreed (2026-12-18), so `app.env` sets `SHOW_SLIDES=true` and learn sessions and
the Study page show the cited slide for every course. The page images are not in the image:
after adding a lecture file, run the generator's `pages` command for the course (every page,
so learners can step through it, D92), then `sh deploy/push_slides.sh` (about 145 MB, no
restart needed). Without the files a slide shows "Slide could not be loaded".

Editors of the project can read the VM's metadata,
so they can see these settings; that is the cost of not having Secret Manager here.

## Looking at it

| Where | What |
|---|---|
| Compute Engine → VM instances → snowlearning-vm → Logs | The containers' output (they log to Cloud Logging) |
| Logs Explorer, query `resource.type="gce_instance"` | Same, searchable |
| `gcloud compute ssh snowlearning-vm --zone=asia-southeast1-b`, then `docker ps`, `docker logs app` | On the machine itself |
| SQL → snowlearning-db | Database CPU, storage, daily backups (19:00 UTC) |
| Cloud Build → History | Image builds |

## Reaching the database from the Mac

Cloud SQL accepts only the VM's IP. To connect from the Mac (for example to load content),
add the Mac's IP for a moment and remove it after:

```bash
MY=$(curl -s -4 https://api.ipify.org)
gcloud sql instances patch snowlearning-db --authorized-networks=136.85.75.191/32,$MY/32
PGPASSWORD=$(cat ~/.config/snowlearning/cloudsql-password) psql \
  "host=34.21.181.209 dbname=revision user=revision sslmode=verify-ca sslrootcert=$HOME/.config/snowlearning/server-ca.pem"
gcloud sql instances patch snowlearning-db --authorized-networks=136.85.75.191/32
```

Leaving out the VM's IP in the first or last command takes the site offline.

## How it was set up (once, 2026-12-15)

1. `gcloud services enable compute.googleapis.com sqladmin.googleapis.com artifactregistry.googleapis.com cloudbuild.googleapis.com`
2. Cloud SQL: `gcloud sql instances create snowlearning-db --database-version=POSTGRES_17 --edition=enterprise --tier=db-f1-micro --region=asia-southeast1 --storage-size=10GB --storage-auto-increase --backup-start-time=19:00`, then `gcloud sql databases create revision` and `gcloud sql users create revision` on it. (`--edition=enterprise` is needed for the small tier on Postgres 16 and later.)
3. `gcloud artifacts repositories create snowlearning --repository-format=docker --location=asia-southeast1`, then the first `gcloud builds submit`.
4. Network: `gcloud compute addresses create snowlearning-ip --region=asia-southeast1`; firewall rule `snowlearning-web` (tcp 80, 443 to the tag `snowlearning-web`); Cloud SQL `--authorized-networks=136.85.75.191/32 --ssl-mode=ENCRYPTED_ONLY`.
5. The VM: `gcloud compute instances create snowlearning-vm --zone=asia-southeast1-b --machine-type=e2-small --image-family=cos-stable --image-project=cos-cloud --boot-disk-size=20GB --address=snowlearning-ip --tags=snowlearning-web --shielded-secure-boot --metadata=sl-host=…,sl-image=…:latest,google-logging-enabled=true --metadata-from-file=startup-script=deploy/vm-startup.sh,sl-env=…/app.env,sl-db-ca=…/server-ca.pem`
6. Firebase (`snowlearning-tt`) → Authentication → Settings → Authorized domains: added `136-85-75-191.sslip.io`.
7. Content: `sh deploy/export_content.sh`, then `psql … -f deploy/content.sql` as in the section above. The file only inserts: loading it into a database that already has the courses fails on the first duplicate and changes nothing. Content added later goes through the generator's `load` command against Cloud SQL.

## Not yet done

- `/api/docs` is public. It shows the API's shape, never data.
- No budget alert: the billing account belongs to the professor.
- After any reboot the start-up script brings the site back by itself (tested).
