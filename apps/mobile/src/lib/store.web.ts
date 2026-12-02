/** In a browser (web preview) there is no secure enclave; fall back to localStorage. */
export const getItem = async (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
export const setItem = async (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } };
export const deleteItem = async (k: string) => { try { localStorage.removeItem(k); } catch { /* ignore */ } };
