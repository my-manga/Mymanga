export const READY = "mymanga-installable";

/** Le navigateur propose l'installation avant que React soit prêt : ce petit script la garde. */
export const KEEP_PROMPT = `addEventListener("beforeinstallprompt",e=>{e.preventDefault();window.installPrompt=e;dispatchEvent(new Event("${READY}"))})`;
