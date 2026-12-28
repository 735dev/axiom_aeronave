package com.axiom.aeronaves;

import android.os.Bundle;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    /** Con un cuadro abierto lo cierra; en una pantalla interna vuelve; en la principal, sale. */
    private static final String BACK =
        "(function(){" +
        "if(document.querySelector('[role=\"dialog\"],[role=\"alertdialog\"],[role=\"listbox\"]')){" +
        "(document.activeElement||document.body).dispatchEvent(" +
        "new KeyboardEvent('keydown',{key:'Escape',code:'Escape',bubbles:true,cancelable:true}));" +
        "return 'closed';}" +
        "return ['/','/login','/clave','/tickets'].indexOf(location.pathname)>=0?'exit':'back';})()";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                WebView view = getBridge() == null ? null : getBridge().getWebView();
                if (view == null) {
                    moveTaskToBack(true);
                    return;
                }
                view.evaluateJavascript(BACK, result -> {
                    if ("\"closed\"".equals(result)) return;
                    if ("\"back\"".equals(result) && view.canGoBack()) view.goBack();
                    else moveTaskToBack(true);
                });
            }
        });
    }
}
