package app.tw2companion;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.JsResult;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

/** Mostra a página do TW2 Companion em ecrã inteiro. Só abre o nosso site; tudo o resto vai para o navegador. */
public class MainActivity extends Activity {
    private static final String HOST = "tw2-companion.vercel.app";
    private static final String HOME = "https://" + HOST + "/";
    private static final String OFFLINE = "<meta name=viewport content='width=device-width'><body style='background:#17110c;color:#f3e9d7;font:18px sans-serif;text-align:center;padding:35vh 24px 0'>"
        + "<b>Sem ligação</b><p>Confirma que o telemóvel tem internet.</p><a style='color:#e8bd62' href='" + HOME + "'>Tentar outra vez</a>";
    private WebView web;

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        web = new WebView(this);
        web.setBackgroundColor(0xFF17110C);
        setContentView(web);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setUserAgentString(s.getUserAgentString() + " TW2App/1.0");
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if ("https".equals(uri.getScheme()) && HOST.equals(uri.getHost())) return false;
                if ("https".equals(uri.getScheme())) {
                    try { startActivity(new Intent(Intent.ACTION_VIEW, uri)); } catch (ActivityNotFoundException e) { /* sem navegador */ }
                }
                return true;
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) view.loadDataWithBaseURL(null, OFFLINE, "text/html", "utf-8", null);
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onJsConfirm(WebView view, String url, String message, JsResult result) {
                return ask(message, result, true);
            }

            @Override
            public boolean onJsAlert(WebView view, String url, String message, JsResult result) {
                return ask(message, result, false);
            }
        });
        web.loadUrl(address(getIntent()));
    }

    private boolean ask(String message, JsResult result, boolean choice) {
        if (isFinishing()) { result.cancel(); return true; }
        AlertDialog.Builder b = new AlertDialog.Builder(this).setMessage(message)
            .setPositiveButton(choice ? "Sim" : "Está bem", (d, w) -> result.confirm()).setOnCancelListener(d -> result.cancel());
        if (choice) b.setNegativeButton("Não", (d, w) -> result.cancel());
        b.show();
        return true;
    }

    /** O código vem do QR (depois do #) ou do botão «Abrir na app». A página guarda-o, por isso só é preciso uma vez. */
    private static String address(Intent intent) {
        Uri uri = intent == null ? null : intent.getData();
        if (uri == null || !uri.isHierarchical()) return HOME;
        String code = "tw2companion".equals(uri.getScheme()) ? firstCode(uri.getFragment(), uri.getQueryParameter("c")) : HOST.equals(uri.getHost()) ? uri.getFragment() : null;
        return code != null && code.matches("[A-Za-z0-9_-]{40,60}") ? HOME + "#" + code : HOME;
    }

    /** O código novo vem no fragmento; o parâmetro antigo continua a servir para quem já tem o link. */
    private static String firstCode(String fragment, String query) {
        if (fragment != null && fragment.matches("[A-Za-z0-9_-]{40,60}")) return fragment;
        return query;
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        String url = address(intent);
        if (!url.equals(HOME)) web.loadUrl(url);
    }

    @Override
    protected void onPause() { web.onPause(); super.onPause(); }

    @Override
    protected void onResume() { super.onResume(); web.onResume(); }

    @Override
    protected void onDestroy() { web.destroy(); super.onDestroy(); }
}
