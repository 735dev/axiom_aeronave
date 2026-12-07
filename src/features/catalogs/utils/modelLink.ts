/** Model code stored on the aircraft. A model just created wins over the form value.

Typing a model that is not in the list clears the form extra. Saving that empty
value used to drop the link. The code returned by the create call is what gets stored.
*/
export function aircraftModelToStore(
  writingNew: boolean,
  createdCode: string | null | undefined,
  formExtra: string,
): string | null {
  if (writingNew) {
    const code = (createdCode ?? '').trim();
    return code || null;
  }
  const chosen = formExtra.trim();
  return chosen || null;
}
