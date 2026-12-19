package io.github.jihoon416.bitjang;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.hardware.biometrics.BiometricManager;
import android.hardware.biometrics.BiometricPrompt;
import android.net.Uri;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.security.keystore.KeyPermanentlyInvalidatedException;
import android.util.Log;
import android.widget.Toast;

import java.nio.charset.StandardCharsets;
import java.security.Signature;

/**
 * Protocol v1 (the other side is plugin/src/helper-companion.ts).
 *
 * <pre>
 * in:  bitjang-helper://pair  (only shows MainActivity)
 * in:  bitjang-helper://unlock?v=1&amp;n=NONCE&amp;vault=NAME
 * out: obsidian://bitjang?v=1&amp;op=unlock&amp;n=NONCE&amp;vault=NAME&amp;sig=..
 *      obsidian://bitjang?v=1&amp;op=fail&amp;n=NONCE&amp;vault=NAME&amp;reason=..
 * </pre>
 *
 * Signing is all a link can ask for: a pairing link only brings up MainActivity, where
 * the user sends the key, and nothing here creates, replaces or deletes it.
 */
public class GateActivity extends Activity {
    private static final String VERSION = "1";
    private static final String TAG = "Bitjang";
    /** The answer goes to Obsidian and nowhere else. */
    static final String TARGET_PACKAGE = "md.obsidian";

    private final CancellationSignal cancellation = new CancellationSignal();
    private String nonce;
    private String vault;
    private boolean answered;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        if (state == null && isPairingLink(getIntent().getData())) {
            // In this app's own task, as from the launcher. A screen that is already
            // there is brought up as it is (SINGLE_TOP), with the code it shows.
            startActivity(new Intent(this, MainActivity.class)
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP
                            | Intent.FLAG_ACTIVITY_SINGLE_TOP));
            finish();
            return;
        }
        // Recreated after the process was lost: the call is over.
        if (state != null || !readRequest(getIntent().getData())) {
            finish();
            return;
        }
        if (!VERSION.equals(getIntent().getData().getQueryParameter("v"))) {
            fail("version");
            return;
        }
        try {
            start();
        } catch (KeyPermanentlyInvalidatedException e) {
            fail("key_invalidated");
        } catch (Exception e) {
            Log.w(TAG, "cannot sign", e);
            fail("unsupported");
        }
    }

    /** Nothing of the link is read beyond this. */
    private static boolean isPairingLink(Uri uri) {
        return uri != null && "bitjang-helper".equals(uri.getScheme()) && "pair".equals(uri.getHost());
    }

    /** Any app can call this: everything is checked, anything else is ignored. */
    private boolean readRequest(Uri uri) {
        if (uri == null || !uri.isHierarchical() || !"bitjang-helper".equals(uri.getScheme())) return false;
        nonce = uri.getQueryParameter("n");
        vault = uri.getQueryParameter("vault");
        if (!"unlock".equals(uri.getHost())) return false;
        if (nonce == null || !nonce.matches("[0-9a-f]{32}")) return false;
        if (vault == null || vault.isEmpty() || vault.length() > 200) return false;
        // A line break would change what the signature says.
        for (int i = 0; i < vault.length(); i++) {
            if (Character.isISOControl(vault.charAt(i))) return false;
        }
        return true;
    }

    private void start() throws Exception {
        BiometricManager manager = getSystemService(BiometricManager.class);
        int can = manager.canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_STRONG);
        if (can == BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED) {
            fail("none_enrolled");
            return;
        }
        if (can != BiometricManager.BIOMETRIC_SUCCESS) {
            fail("unsupported");
            return;
        }

        Signature signature = Keys.signer();
        if (signature == null) {
            fail("no_key");
            return;
        }

        BiometricPrompt prompt = new BiometricPrompt.Builder(this)
                .setTitle(getString(R.string.gate_title))
                .setSubtitle(getString(R.string.gate_subtitle, vault))
                .setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_STRONG)
                .setNegativeButton(getString(R.string.cancel), getMainExecutor(), (dialog, which) -> fail("cancel"))
                .build();

        prompt.authenticate(new BiometricPrompt.CryptoObject(signature), cancellation, getMainExecutor(),
                new BiometricPrompt.AuthenticationCallback() {
                    @Override
                    public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result) {
                        signed(result.getCryptoObject().getSignature());
                    }

                    @Override
                    public void onAuthenticationError(int error, CharSequence message) {
                        if (error == BiometricPrompt.BIOMETRIC_ERROR_CANCELED) {
                            // Taken away by the system (e.g. the home button). Answering
                            // now would pull Obsidian back to the front.
                            finish();
                        } else if (error == BiometricPrompt.BIOMETRIC_ERROR_LOCKOUT
                                || error == BiometricPrompt.BIOMETRIC_ERROR_LOCKOUT_PERMANENT) {
                            fail("lockout");
                        } else {
                            fail("cancel");
                        }
                    }
                });
    }

    private void signed(Signature signature) {
        final String value;
        try {
            String message = "bitjang:v1\nunlock\n" + vault + "\n" + nonce;
            signature.update(message.getBytes(StandardCharsets.UTF_8));
            value = Keys.encode(signature.sign());
        } catch (Exception e) {
            Log.w(TAG, "signing failed", e);
            fail("unsupported");
            return;
        }
        send(answer("unlock").appendQueryParameter("sig", value).build());
    }

    private Uri.Builder answer(String answerOp) {
        return new Uri.Builder()
                .scheme("obsidian")
                .authority("bitjang")
                .appendQueryParameter("v", VERSION)
                .appendQueryParameter("op", answerOp)
                .appendQueryParameter("n", nonce)
                .appendQueryParameter("vault", vault);
    }

    private void fail(String reason) {
        send(answer("fail").appendQueryParameter("reason", reason).build());
    }

    private void send(Uri uri) {
        if (answered) return;
        answered = true;
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, uri).setPackage(TARGET_PACKAGE));
        } catch (ActivityNotFoundException e) {
            Toast.makeText(this, getString(R.string.obsidian_not_found), Toast.LENGTH_LONG).show();
        }
        finish();
    }

    /** Left the screen without an answer (home button): give up quietly. */
    @Override
    protected void onStop() {
        super.onStop();
        if (!isChangingConfigurations()) {
            cancellation.cancel();
            finish();
        }
    }
}
