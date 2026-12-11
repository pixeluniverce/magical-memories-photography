# Face recognition setup (AWS Rekognition)

The app uses Amazon Rekognition as an external managed API through the AWS SDK. Nothing runs outside Vercel.

## 1. IAM user
AWS console → IAM → Users → Create user (no console access) → attach an inline policy:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": [
        "rekognition:CreateCollection",
        "rekognition:DeleteCollection",
        "rekognition:ListCollections",
        "rekognition:IndexFaces",
        "rekognition:SearchFacesByImage",
        "rekognition:DeleteFaces"
      ],
      "Resource": "*"
    }
  ]
}
```

Create an access key (type: application running outside AWS).

## 2. Variables
| Variable | Example |
|---|---|
| `AWS_REKOGNITION_REGION` | `ap-south-1` (Mumbai) or another region with Rekognition |
| `AWS_REKOGNITION_ACCESS_KEY_ID` | from step 1 |
| `AWS_REKOGNITION_SECRET_ACCESS_KEY` | from step 1 |
| `FACE_COLLECTION_PREFIX` | optional, default `magical-memories` |
| `FACE_MATCH_THRESHOLD` | optional, 70–99, default 90 (higher = stricter) |

## 3. How data is isolated
Each event gets its own collection `<prefix>-<eventId>`. Searches only ever query the signed-in guest’s event collection. Deleting an event or its face data deletes the collection.

## Cost and consent
Rekognition charges per image indexed and per search, plus a small monthly fee per stored face. Biometric data is sensitive; the guest UI requires explicit consent before selfie search, and the studio should tell clients that event photos are face-indexed. Check the requirements of the data-protection law that applies to you.
