// Commands the player can type in the answer box instead of a place name.
//
// "/complete" fills in every answer of the current game, as if all of them had been
// found (handy for screenshots and videos). To change the command, edit this line:
export const COMPLETE_COMMAND = '/complete';

/** Is this text the "fill in everything" command? (capital letters and spaces around it are fine) */
export const isCompleteCommand = (text) => text.trim().toLowerCase() === COMPLETE_COMMAND;
