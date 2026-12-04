/** Asks the browser not to clear our storage. A refusal is logged and ignored. */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (await navigator.storage.persisted()) return true;
    const granted = await navigator.storage.persist();
    if (!granted) console.info('Persistent storage was refused');
    return granted;
  } catch (error) {
    console.warn('Persistent storage is not available', error);
    return false;
  }
}
