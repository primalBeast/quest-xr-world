export function playArrival(worldReady: boolean, known: boolean, alreadyVisible: boolean): boolean {
  return worldReady && !known && !alreadyVisible;
}
