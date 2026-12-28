import { AuthSession } from 'src/app/services/auth-session';

/**
 * Fetches an invoice PDF and saves it under the name the server gives it (Patient_Name_Invoice_26004857.pdf).
 * Do not open it as a blob: link in a tab: the browser then shows and saves a random ID instead of the name.
 * Resolves to null when saved, 'missing' when the server has no PDF (404), otherwise the reason.
 */
export function downloadPdf(url: string): Promise<string | null> {
  return fetch(url, { headers: AuthSession.token ? { Authorization: 'Bearer ' + AuthSession.token } : {} })
    .then((res): Promise<string | null> | string => {
      if (res.status === 404) { return 'missing'; }
      if (!res.ok) { return 'The server could not make the invoice PDF (error ' + res.status + ').'; }
      return res.blob().then(file => {
        // An error page must never be saved as an "invoice".
        if (file.type.indexOf('pdf') < 0) { return 'The server did not send a PDF.'; }
        const link = document.createElement('a');
        link.href = URL.createObjectURL(file);
        link.download = fileNameFrom(res.headers.get('Content-Disposition'));
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        setTimeout(() => URL.revokeObjectURL(link.href), 60 * 1000);
        return null;
      });
    })
    .catch(() => 'Could not download the invoice. Check your connection and try again.');
}

// filename* carries names that are not plain English letters, so it is read first.
export function fileNameFrom(header: string | null): string {
  const utf8 = /filename\*=UTF-8''([^;]+)/i.exec(header || '');
  if (utf8) { try { return decodeURIComponent(utf8[1]); } catch (e) { /* use the plain name */ } }
  const plain = /filename="?([^";]+)"?/i.exec(header || '');
  return plain ? plain[1] : 'Invoice.pdf';
}
