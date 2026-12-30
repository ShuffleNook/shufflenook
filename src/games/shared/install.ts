interface InstallPrompt extends Event { prompt(): Promise<void> }

/** Fills a box in the menu with the right way to install on this device, or hides it once installed. */
export function setUpInstall(box: HTMLElement) {
  const text = box.querySelector('p')!, button = box.querySelector('button')!;
  if (matchMedia('(display-mode: standalone)').matches) { box.hidden = true; return; }
  button.hidden = true;
  addEventListener('beforeinstallprompt', (ev) => {
    ev.preventDefault();
    button.hidden = false;
    text.textContent = 'Add ShuffleNook to this device. It works without a connection.';
    button.onclick = async () => { await (ev as InstallPrompt).prompt(); button.hidden = true; };
  });
  addEventListener('appinstalled', () => { box.hidden = true; });
}
