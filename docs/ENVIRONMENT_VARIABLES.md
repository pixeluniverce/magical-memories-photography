# Environment variables

| Variable | Required | Description |
|---|---|---|
| `DATABASE_URL` | yes | Neon **pooled** URL, with `sslmode=require&pgbouncer=true&connect_timeout=15` |
| `DIRECT_URL` | yes | Neon **direct** URL, `sslmode=require` (migrations) |
| `AUTH_SECRET` | yes | ≥ 32 random chars; signs admin and guest sessions. `openssl rand -base64 48` |
| `SETUP_TOKEN` | yes | ≥ 16 random chars; needed once to create the first admin. `openssl rand -hex 24` |
| `CLOUDFLARE_ACCOUNT_ID` | yes | R2 account ID (32 hex chars) |
| `CLOUDFLARE_R2_ACCESS_KEY_ID` | yes | R2 API token access key |
| `CLOUDFLARE_R2_SECRET_ACCESS_KEY` | yes | R2 API token secret |
| `CLOUDFLARE_R2_BUCKET_NAME` | yes | Private bucket name |
| `AWS_REKOGNITION_REGION` | for face search | e.g. `ap-south-1` |
| `AWS_REKOGNITION_ACCESS_KEY_ID` | for face search | IAM access key |
| `AWS_REKOGNITION_SECRET_ACCESS_KEY` | for face search | IAM secret |
| `FACE_COLLECTION_PREFIX` | no | default `magical-memories` |
| `FACE_MATCH_THRESHOLD` | no | 70–99, default 90 |
| `TWILIO_ACCOUNT_SID` | for guest access | Twilio account SID |
| `TWILIO_AUTH_TOKEN` | for guest access | Twilio auth token |
| `TWILIO_VERIFY_SERVICE_SID` | for guest access | Verify service SID (`VA…`) |
| `DEFAULT_COUNTRY_CODE` | no | default `+91` |

Without Rekognition variables the app runs with selfie search off. Without Twilio variables guests cannot sign in.

Changing a variable in Vercel requires a redeploy (Deployments → … → Redeploy) to take effect. Changing `AUTH_SECRET` signs everyone out.
