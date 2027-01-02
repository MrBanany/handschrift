/**
 * Should the "Zum Home-Bildschirm" tip show? Only in Safari on iPhone/iPad, and not inside the home-screen app itself.
 * iPadOS Safari reports itself as a Mac, so a Mac with a touch screen counts as an iPad.
 */
export function iosSafariHint(ua: string, platform: string, maxTouchPoints: number, standalone: boolean) {
  if (standalone) return false;
  const iOS = /iPad|iPhone|iPod/.test(ua) || (platform === 'MacIntel' && maxTouchPoints > 1);
  // Chrome, Firefox, Edge and Opera on iOS name themselves in the UA; only Safari is left without such a tag.
  return iOS && /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS/.test(ua);
}

/** [teilen], [plus] and [symbol] in a step stand for the share icon, the plus in Safari's menu and the app's own icon. */
export interface Guide { title: string; why: string; steps: string[]; copyLink: boolean }
/** How this device puts the app on its home screen; null where that makes no sense (a computer) or nobody knows the way. */
export function installGuide(ua: string, platform: string, maxTouchPoints: number): Guide | null {
  const iPad = /iPad/.test(ua) || (platform === 'MacIntel' && maxTouchPoints > 1), iOS = iPad || /iPhone|iPod/.test(ua), android = /Android/.test(ua);
  if (!iOS && !android) return null;
  const why = android ? 'Dann startet sie wie eine richtige App, auch ohne Internet.' // Chrome and the installed app share their storage, Safari and the home screen do not
    : 'Mach das vor dem Schreiben: Die App dort merkt sich deine Schrift getrennt vom Browser. Sonst schreibst du alles zweimal.';
  if (/Instagram|FBAN|FBAV|musical_ly|Bytedance|TikTok|trill/i.test(ua)) { // the browser inside another app can't do it
    const browser = iOS ? 'Safari' : 'Chrome';
    return { title: `Öffne die Seite in ${browser}`, why: 'Du bist gerade im Browser einer anderen App. Dort geht vieles nicht, zum Beispiel das Öffnen in GoodNotes.', copyLink: true,
      steps: ['Tippe unten auf „Link kopieren“.', `Öffne ${browser} und füge den Link oben in die Adresszeile ein.`, 'Mach dort weiter.'] };
  }
  const title = 'Leg die App auf deinen Home-Bildschirm';
  if (android) return { title, why, copyLink: false, steps: ['Tippe in Chrome oben rechts auf die drei Punkte.', 'Wähle „Installieren und Verknüpfung erstellen“, dann „Installieren“.', 'Öffne die App ab jetzt über das neue Symbol [symbol].'] };
  return { title, why, copyLink: false, steps: [
    iPad ? 'Tippe in Safari oben rechts auf „Teilen“ [teilen].' : 'Tippe in Safari auf „Teilen“ [teilen]. Siehst du es nicht, tippe erst auf die drei Punkte.',
    `Wähle „${iPad ? 'Zum Home-Bildschirm' : 'Zu Home-Bildschirm hinzufügen'}“ [plus]. Fehlt der Eintrag, tippe auf „Mehr“ oder scroll nach unten.`,
    'Lass „Als Web-App öffnen“ an und tippe auf „Hinzufügen“.',
    'Öffne die App ab jetzt über das neue Symbol [symbol].'] };
}
