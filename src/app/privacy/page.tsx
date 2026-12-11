export const metadata = { title: "Privacy & face data" };

export default function Privacy() {
  return (
    <main className="wrap" style={{ maxWidth: 720 }}>
      <h1 className="brand" style={{ fontSize: "2.2rem" }}>Privacy and face data</h1>
      <p>Galleries are private. Each event has its own access code, and you must verify your mobile number by one-time code before you can see any photo. Photos are stored in a private bucket and shown only through links that expire.</p>
      <h2>Finding your photos with a selfie</h2>
      <p>Selfie search is optional and only runs after you tick the consent box. Your selfie is sent once to our face-recognition provider (Amazon Rekognition) to compare against faces found in this event’s photos only. We do not store your selfie.</p>
      <p>Face data from event photos is kept in a separate index for each event. The studio can delete an event’s entire face index at any time, and deleting an event or a photo deletes its face data too.</p>
      <h2>Withdrawing consent</h2>
      <p>Inside the gallery, use “Withdraw face-search consent”. To have face data from event photos removed, contact the studio and ask for that event’s face index to be deleted.</p>
    </main>
  );
}
