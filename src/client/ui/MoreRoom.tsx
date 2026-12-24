/** Where to turn for more properties than the account comes with. */
export function MoreRoom({ contactEmail }: { contactEmail: string | null }) {
  if (!contactEmail) return 'Ask whoever runs this site for more.';
  return (
    <>
      Write to <a href={`mailto:${contactEmail}?subject=More%20properties`}>{contactEmail}</a> and we’ll make
      room.
    </>
  );
}
