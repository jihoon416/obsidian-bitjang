package io.github.jihoon416.bitjang;

import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;

import java.nio.ByteBuffer;
import java.security.SecureRandom;
import java.nio.charset.StandardCharsets;
import java.security.InvalidKeyException;
import java.security.KeyPairGenerator;
import java.security.KeyStore;
import java.security.MessageDigest;
import java.security.PrivateKey;
import java.security.Signature;
import java.security.spec.ECGenParameterSpec;
import java.util.Locale;

/**
 * The one key of this phone. Only {@link MainActivity}, which the user opens and
 * taps, creates or replaces it; a link from another app never does.
 */
final class Keys {
    private static final String KEYSTORE = "AndroidKeyStore";
    private static final String ALIAS = "gate-v1";

    private Keys() {
    }

    private static KeyStore store() throws Exception {
        KeyStore store = KeyStore.getInstance(KEYSTORE);
        store.load(null);
        return store;
    }

    /**
     * A signature that is ready for the fingerprint prompt, or null if there is
     * no key. Throws {@code KeyPermanentlyInvalidatedException} for a key that a
     * newly enrolled finger has voided; any other {@link InvalidKeyException} does
     * not say that the key is lost.
     */
    static Signature signer() throws Exception {
        PrivateKey key = (PrivateKey) store().getKey(ALIAS, null);
        if (key == null) return null;
        Signature signature = Signature.getInstance("SHA256withECDSA");
        signature.initSign(key);
        return signature;
    }

    /** Replaces whatever is there. */
    static void create() throws Exception {
        KeyPairGenerator generator = KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_EC, KEYSTORE);
        generator.initialize(new KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_SIGN)
                .setAlgorithmParameterSpec(new ECGenParameterSpec("secp256r1"))
                .setDigests(KeyProperties.DIGEST_SHA256)
                .setUserAuthenticationRequired(true)
                // 0: a fingerprint for every single signature.
                .setUserAuthenticationParameters(0, KeyProperties.AUTH_BIOMETRIC_STRONG)
                .setInvalidatedByBiometricEnrollment(true)
                .build());
        generator.generateKeyPair();
    }

    /** X.509 form, what the plugin stores. */
    static byte[] publicKey() throws Exception {
        return store().getCertificate(ALIAS).getPublicKey().getEncoded();
    }

    /** Six digits that the plugin computes the same way from the pasted key. */
    /** For pasting by hand: of the key alone, as before "Connect with this code". */
    static String confirmationCode(byte[] publicKey) throws Exception {
        return sixDigits(publicKey);
    }

    /** For "Connect with this code": of the key and the number drawn for the offer. */
    static String offerCode(String publicKey, String nonce) throws Exception {
        return sixDigits(("bitjang:pair\n" + publicKey + "\n" + nonce).getBytes(StandardCharsets.UTF_8));
    }

    static String newNonce() {
        byte[] bytes = new byte[16];
        new SecureRandom().nextBytes(bytes);
        StringBuilder hex = new StringBuilder();
        for (byte b : bytes) hex.append(String.format(Locale.ROOT, "%02x", b & 0xff));
        return hex.toString();
    }

    private static String sixDigits(byte[] data) throws Exception {
        byte[] hash = MessageDigest.getInstance("SHA-256").digest(data);
        long value = ByteBuffer.wrap(hash).getInt() & 0xffffffffL;
        return String.format(Locale.ROOT, "%06d", value % 1_000_000);
    }

    static String encode(byte[] data) {
        return Base64.encodeToString(data, Base64.URL_SAFE | Base64.NO_WRAP | Base64.NO_PADDING);
    }
}
