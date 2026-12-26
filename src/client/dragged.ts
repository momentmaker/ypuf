/** Some browsers call a picture of the page itself a file, too. */
let isFromHere = false;

const land = (): void => {
  isFromHere = false;
};

/** Listens from the start, because a picture can be lifted before anything here waits for files. */
export function noticeDrags(): void {
  window.addEventListener('dragstart', () => {
    isFromHere = true;
  });
  window.addEventListener('dragend', land);
  // The picture may be gone before anyone lets go of it, and then no dragend gets here.
  window.addEventListener('pointermove', land);
}

/** Whether somebody drags files from their computer over the page, with nothing else open on top of it. */
export const bringsFiles = ({ dataTransfer }: DragEvent): boolean =>
  !isFromHere &&
  dataTransfer?.types.includes('Files') === true &&
  document.querySelector('dialog[open]') === null;
