package io.github.jihoon416.bitjang;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Intent;
import android.content.res.TypedArray;
import android.hardware.biometrics.BiometricManager;
import android.net.Uri;
import android.os.Bundle;
import android.os.SystemClock;
import android.security.keystore.KeyPermanentlyInvalidatedException;
import android.util.Log;
import android.util.TypedValue;
import android.view.View;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import java.security.InvalidKeyException;

/**
 * Opened by the user, from the launcher or the plugin's button, for pairing. "Connect with this code" sends the
 * public key to Obsidian, where the user picks the code shown here; it can also be
 * copied and pasted by hand.
 */
public class MainActivity extends Activity {
    private LinearLayout page;
    /** Part of the code on screen and of the offer; see Keys.offerCode. */
    private String nonce;
    private long nonceAt;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        page = new LinearLayout(this);
        page.setOrientation(LinearLayout.VERTICAL);
        int gap = Math.round(24 * getResources().getDisplayMetrics().density);
        page.setPadding(gap, gap, gap, gap);
        ScrollView scroll = new ScrollView(this);
        // Android 15+ draws behind the system bars otherwise.
        scroll.setFitsSystemWindows(true);
        scroll.addView(page);
        setContentView(scroll);
    }

    /** Again on every return: a finger may have been enrolled meanwhile. */
    @Override
    protected void onResume() {
        super.onResume();
        show();
    }

    private void show() {
        // Kept while the user goes to Obsidian and back, not for long.
        if (nonce == null || SystemClock.elapsedRealtime() - nonceAt > 5 * 60_000) {
            nonce = Keys.newNonce();
            nonceAt = SystemClock.elapsedRealtime();
        }
        page.removeAllViews();
        text(getString(R.string.app_name), 22);
        BiometricManager manager = getSystemService(BiometricManager.class);
        int can = manager.canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_STRONG);
        if (can != BiometricManager.BIOMETRIC_SUCCESS) {
            text(can == BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED
                    ? getString(R.string.no_fingerprint_enrolled)
                    : getString(R.string.sensor_unavailable), 16);
            return;
        }
        try {
            if (Keys.signer() == null) {
                text(getString(R.string.no_key_yet), 16);
                button(getString(R.string.create_key), view -> createKey());
                return;
            }
        } catch (KeyPermanentlyInvalidatedException e) {
            text(getString(R.string.key_invalidated), 16);
            button(getString(R.string.create_new_key), view -> createKey());
            return;
        } catch (InvalidKeyException e) {
            // May pass by itself, so the old key goes only on an explicit yes.
            Log.w("Bitjang", "key problem", e);
            text(getString(R.string.key_unusable), 16);
            button(getString(R.string.replace_key), view -> confirmReplace());
            return;
        } catch (Exception e) {
            failed(e);
            return;
        }
        try {
            byte[] publicKey = Keys.publicKey();
            String encoded = Keys.encode(publicKey);
            text(getString(R.string.confirmation_code), 16);
            text(Keys.offerCode(encoded, nonce), 40);
            text(getString(R.string.pairing_steps), 16);
            button(getString(R.string.connect_obsidian), view -> connect());
            secondaryText(getString(R.string.copy_instead), 14);
            button(getString(R.string.copy_public_key), view -> {
                getSystemService(ClipboardManager.class)
                        .setPrimaryClip(ClipData.newPlainText(getString(R.string.clip_label), encoded));
                Toast.makeText(this, R.string.copied, Toast.LENGTH_SHORT).show();
            });
            secondaryText(getString(R.string.paste_code, Keys.confirmationCode(publicKey)), 14);
            secondaryText(getString(R.string.public_key_note), 14);
            secondaryText(encoded, 12).setTextIsSelectable(true);
        } catch (Exception e) {
            failed(e);
        }
    }

    private void confirmReplace() {
        new AlertDialog.Builder(this)
                .setTitle(R.string.discard_title)
                .setMessage(R.string.discard_message)
                .setNegativeButton(R.string.cancel, null)
                .setPositiveButton(R.string.discard_confirm, (dialog, which) -> createKey())
                .show();
    }

    private void createKey() {
        try {
            Keys.create();
            show();
        } catch (Exception e) {
            failed(e);
        }
    }

    /**
     * Offers the public key to Obsidian, and to no other package. The plugin takes it
     * only while its connect dialog is open and after the user has picked the code.
     */
    private void connect() {
        try {
            Uri offer = Uri.parse("obsidian://bitjang?v=1&op=offer&pk=" + Keys.encode(Keys.publicKey())
                    + "&r=" + nonce);
            startActivity(new Intent(Intent.ACTION_VIEW, offer)
                    .setPackage(GateActivity.TARGET_PACKAGE)
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        } catch (ActivityNotFoundException e) {
            Toast.makeText(this, R.string.obsidian_not_found, Toast.LENGTH_LONG).show();
        } catch (Exception e) {
            failed(e);
        }
    }

    private void failed(Exception e) {
        Log.w("Bitjang", "key problem", e);
        text(getString(R.string.key_error), 16);
    }

    /** In the theme's primary text colour: the default grey of a TextView looks disabled. */
    private TextView text(String value, int sp) {
        TextView view = secondaryText(value, sp);
        TypedArray theme = obtainStyledAttributes(new int[] {android.R.attr.textColorPrimary});
        view.setTextColor(theme.getColorStateList(0));
        theme.recycle();
        return view;
    }

    /** In the default (dimmer) colour, for what nobody has to read. */
    private TextView secondaryText(String value, int sp) {
        TextView view = new TextView(this);
        view.setText(value);
        view.setTextSize(TypedValue.COMPLEX_UNIT_SP, sp);
        view.setPadding(0, 0, 0, sp);
        page.addView(view);
        return view;
    }

    private void button(String label, View.OnClickListener action) {
        Button button = new Button(this);
        button.setText(label);
        button.setOnClickListener(action);
        page.addView(button);
    }
}
