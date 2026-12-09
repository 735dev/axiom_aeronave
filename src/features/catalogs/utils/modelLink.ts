/** Model code stored on the aircraft. A model just created wins over the form value.

Typing a model that is not in the list clears the form extra. Saving that empty
value used to drop the link. The code returned by the create call is what gets stored.
*/
/** A typed name that should replace the catalog label. Blank or unchanged returns null. */
export function renamedCatalogName(current: string | undefined, typed: string): string | null {
  const next = typed.trim();
  if (!current || !next || next === current.trim()) return null;
  return next;
}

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
