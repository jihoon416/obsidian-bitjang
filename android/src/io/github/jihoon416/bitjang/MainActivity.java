package io.github.jihoon416.bitjang;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Intent;
import android.content.res.TypedArray;
import android.graphics.Typeface;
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
 * copied and pasted by hand, from a section that is folded away until asked for.
 */
public class MainActivity extends Activity {
    private static final String MANUAL_OPEN = "manualOpen";
    private static final String NONCE = "nonce";
    private static final String NONCE_AT = "nonceAt";
    private static final String JUST_CREATED = "justCreated";
    private static final String CREATE_FAILED = "createFailed";

    private ScrollView scroll;
    /** What the last "create key" tap led to, shown at the top until the app is left. */
    private boolean justCreated;
    private boolean createFailed;

    private LinearLayout page;
    /** Where {@link #text} and {@link #button} add: the page, or the folded section. */
    private LinearLayout target;
    /** The folded section; kept open over the trip to Obsidian and back. */
    private boolean manualOpen;
    /** Part of the code on screen and of the offer; see Keys.offerCode. */
    private String nonce;
    private long nonceAt;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        if (state != null) {
            manualOpen = state.getBoolean(MANUAL_OPEN);
            // A rotation must not change the code the user has just noted.
            nonce = state.getString(NONCE);
            nonceAt = state.getLong(NONCE_AT);
            justCreated = state.getBoolean(JUST_CREATED);
            createFailed = state.getBoolean(CREATE_FAILED);
        }
        page = new LinearLayout(this);
        page.setOrientation(LinearLayout.VERTICAL);
        int gap = Math.round(24 * getResources().getDisplayMetrics().density);
        page.setPadding(gap, gap, gap, gap);
        scroll = new ScrollView(this);
        // Android 15+ draws behind the system bars otherwise.
        scroll.setFitsSystemWindows(true);
        scroll.addView(page);
        setContentView(scroll);
    }

    @Override
    protected void onSaveInstanceState(Bundle state) {
        super.onSaveInstanceState(state);
        state.putBoolean(MANUAL_OPEN, manualOpen);
        state.putString(NONCE, nonce);
        state.putLong(NONCE_AT, nonceAt);
        state.putBoolean(JUST_CREATED, justCreated);
        state.putBoolean(CREATE_FAILED, createFailed);
    }

    @Override
    protected void onStop() {
        super.onStop();
        if (!isChangingConfigurations()) {
            justCreated = false;
            createFailed = false;
        }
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
        target = page;
        text(getString(R.string.app_name), 22);
        if (createFailed) text(getString(R.string.key_error), 16).setTypeface(Typeface.DEFAULT_BOLD);
        boolean hasKey = showKey();
        // At the bottom and quiet: rarely needed, but never something to search for.
        if (hasKey) quietButton(getString(R.string.create_new_key), view -> confirmReplace())
                .setFilterTouchesWhenObscured(true);
        quietButton(getString(R.string.privacy_policy), view -> openPrivacyPolicy());
    }

    /** What depends on the sensor and the key; true if a working key is on screen. */
    private boolean showKey() {
        BiometricManager manager = getSystemService(BiometricManager.class);
        int can = manager.canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_STRONG);
        if (can != BiometricManager.BIOMETRIC_SUCCESS) {
            text(can == BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED
                    ? getString(R.string.no_fingerprint_enrolled)
                    : getString(R.string.sensor_unavailable), 16);
            return false;
        }
        try {
            if (Keys.signer() == null) {
                text(getString(R.string.no_key_yet), 16);
                button(getString(R.string.create_key), view -> createKey());
                return false;
            }
        } catch (KeyPermanentlyInvalidatedException e) {
            text(getString(R.string.key_invalidated), 16);
            button(getString(R.string.create_new_key), view -> createKey());
            return false;
        } catch (InvalidKeyException e) {
            // May pass by itself, so the old key goes only on an explicit yes.
            Log.w("Bitjang", "key problem", e);
            text(getString(R.string.key_unusable), 16);
            button(getString(R.string.replace_key), view -> confirmReplace())
                    .setFilterTouchesWhenObscured(true);
            return false;
        } catch (Exception e) {
            failed(e);
            return false;
        }
        try {
            byte[] publicKey = Keys.publicKey();
            String encoded = Keys.encode(publicKey);
            text(getString(justCreated ? R.string.key_created : R.string.key_ready), 16).setTypeface(Typeface.DEFAULT_BOLD);
            text(getString(R.string.confirmation_code), 16);
            String code = Keys.offerCode(encoded, nonce);
            // TalkBack reads the digits one by one, not as a number in the hundred thousands.
            text(code, 40).setContentDescription(String.join(" ", code.split("")));
            text(getString(R.string.pairing_prerequisites), 16);
            text(getString(R.string.pairing_steps), 16);
            button(getString(R.string.connect_obsidian), view -> connect());
            addManualPath(publicKey, encoded);
            return true;
        } catch (Exception e) {
            failed(e);
            return false;
        }
    }

    /** Copy and paste, for when the connect button gets no reaction. */
    private void addManualPath(byte[] publicKey, String encoded) throws Exception {
        Button toggle = quietButton("", null);
        LinearLayout manual = new LinearLayout(this);
        manual.setOrientation(LinearLayout.VERTICAL);
        page.addView(manual);
        target = manual;
        secondaryText(getString(R.string.copy_instead), 14);
        button(getString(R.string.copy_public_key), view -> {
            getSystemService(ClipboardManager.class)
                    .setPrimaryClip(ClipData.newPlainText(getString(R.string.clip_label), encoded));
            Toast.makeText(this, R.string.copied, Toast.LENGTH_SHORT).show();
        });
        secondaryText(getString(R.string.paste_code, Keys.confirmationCode(publicKey)), 14);
        secondaryText(getString(R.string.public_key_note), 14);
        secondaryText(encoded, 12).setTextIsSelectable(true);
        target = page;
        toggle.setOnClickListener(view -> {
            manualOpen = !manualOpen;
            showManual(toggle, manual);
        });
        showManual(toggle, manual);
    }

    private void showManual(Button toggle, View manual) {
        String label = getString(R.string.manual_toggle);
        toggle.setText((manualOpen ? "\u25BE " : "\u25B8 ") + label);
        // Without the triangle, which would be read out.
        toggle.setContentDescription(label);
        toggle.setStateDescription(getString(manualOpen ? R.string.expanded : R.string.collapsed));
        manual.setVisibility(manualOpen ? View.VISIBLE : View.GONE);
    }

    private void openPrivacyPolicy() {
        String url = getString(R.string.privacy_url);
        try {
            // The browser loads it: this app has no internet permission.
            startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
        } catch (ActivityNotFoundException e) {
            Toast.makeText(this, url, Toast.LENGTH_LONG).show();
        }
    }

    private void confirmReplace() {
        AlertDialog dialog = new AlertDialog.Builder(this)
                .setTitle(R.string.discard_title)
                .setMessage(R.string.discard_message)
                .setNegativeButton(R.string.cancel, null)
                .setPositiveButton(R.string.discard_confirm, (shown, which) -> createKey())
                .show();
        dialog.getButton(AlertDialog.BUTTON_POSITIVE).setFilterTouchesWhenObscured(true);
        // Enter on a keyboard cancels.
        dialog.getButton(AlertDialog.BUTTON_NEGATIVE).requestFocus();
    }

    private void createKey() {
        try {
            Keys.create();
            justCreated = true;
            createFailed = false;
        } catch (Exception e) {
            Log.w("Bitjang", "key problem", e);
            justCreated = false;
            createFailed = true;
        }
        // The tap was at the bottom; what came of it is said at the top.
        show();
        scroll.scrollTo(0, 0);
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
        target.addView(view);
        return view;
    }

    private Button button(String label, View.OnClickListener action) {
        return add(new Button(this), label, action);
    }

    /** A button without a background, in the dimmer colour. */
    private Button quietButton(String label, View.OnClickListener action) {
        Button button = add(new Button(this, null, android.R.attr.borderlessButtonStyle), label, action);
        TypedArray theme = obtainStyledAttributes(new int[] {android.R.attr.textColorSecondary});
        button.setTextColor(theme.getColorStateList(0));
        theme.recycle();
        button.setAllCaps(false);
        return button;
    }

    private Button add(Button button, String label, View.OnClickListener action) {
        button.setText(label);
        button.setOnClickListener(action);
        target.addView(button);
        return button;
    }
}
