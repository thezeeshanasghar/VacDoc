import { AuthSession } from 'src/app/services/auth-session';

/**
 * Opens a PDF in a new tab. Call it straight from the tap: the tab is opened at once (a tab opened after a
 * slow download is blocked by the browser) and shows "Preparing" until the file arrives.
 * Resolves to null when shown, 'missing' when the server has no PDF (404), otherwise the reason.
 */
export function openPdfTab(url: string, tab?: Window | null): Promise<string | null> {
  const win = tab === undefined ? openWaitingTab() : tab;
  const fail = (why: string) => { if (win && !win.closed) { win.close(); } return why; };
  return fetch(url, { headers: AuthSession.token ? { Authorization: 'Bearer ' + AuthSession.token } : {} })
    .then((res): Promise<string | null> | string => {
      if (res.status === 404) { return fail('missing'); }
      if (!res.ok) { return fail('The server could not make the invoice PDF (error ' + res.status + ').'); }
      return res.blob().then(file => {
        // An error page must never open as an "invoice".
        if (file.type.indexOf('pdf') < 0) { return fail('The server did not send a PDF.'); }
        const link = URL.createObjectURL(new Blob([file], { type: 'application/pdf' }));
        setTimeout(() => URL.revokeObjectURL(link), 10 * 60 * 1000);
        if (win && !win.closed) { win.location.href = link; return null; }
        return 'Your browser blocked the PDF tab. Allow pop-ups for this site and try again.';
      });
    })
    .catch(() => fail('Could not download the invoice. Check your connection and try again.'));
}

export function openWaitingTab(): Window | null {
  const win = window.open('', '_blank');
  if (win) {
    win.document.title = 'Invoice';
    win.document.body.innerHTML = '<p style="font:18px sans-serif;padding:24px">Preparing the invoice PDF...</p>';
  }
  return win;
}
