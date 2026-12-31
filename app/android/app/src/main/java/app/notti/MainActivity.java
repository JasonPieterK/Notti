package app.notti;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ContentValues;
import android.content.ContentUris;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.print.PrintManager;
import android.util.Base64;
import android.provider.MediaStore;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowInsetsController;
import android.view.WindowInsets;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.text.TextRecognition;
import com.google.mlkit.vision.text.TextRecognizer;
import com.google.mlkit.vision.text.latin.TextRecognizerOptions;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import org.json.JSONArray;
import org.json.JSONObject;

/** Shows the web app from the files inside the APK. Only sync, after sign-in, uses the internet. */
public class MainActivity extends Activity {
    // Android reserves this name for files inside an app, so it can never be a real website.
    private static final String HOST = "appassets.androidplatform.net", START = "https://" + HOST + "/index.html";
    private static final Map<String, String> TYPES = Map.of("html", "text/html", "js", "text/javascript", "css", "text/css",
            "svg", "image/svg+xml", "wasm", "application/wasm", "webp", "image/webp", "woff2", "font/woff2", "txt", "text/plain");
    private static final int PICK = 1, SAVE = 2, MIC = 3, SAVE_FILE = 4, STORE = 5;

    private WebView web;
    private ValueCallback<Uri[]> picked;
    private Uri photo;
    private PermissionRequest mic;
    private volatile String link; // what the browser brought back from a sign-in, until the page takes it

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        keepLink(getIntent());
        open();
        checkWebView();
    }

    @Override
    protected void onNewIntent(Intent in) {
        super.onNewIntent(in);
        if (keepLink(in)) web.evaluateJavascript("window.authReturn && authReturn()", null);
    }

    private boolean keepLink(Intent in) {
        Uri u = in == null ? null : in.getData();
        if (u == null || !"notti".equals(u.getScheme()) || !"auth".equals(u.getHost())) return false;
        link = u.toString();
        return true;
    }

    /** An old Android System WebView cannot run the page, so tell the user instead of showing an empty screen. */
    private void checkWebView() {
        PackageInfo p = WebView.getCurrentWebViewPackage();
        if (p == null || p.versionName == null) return;
        String major = p.versionName.split("\\.")[0];
        if (major.matches("\\d+") && Integer.parseInt(major) < 69) {
            new AlertDialog.Builder(this).setMessage(R.string.old_webview).setPositiveButton(android.R.string.ok, null).show();
        }
    }

    private void open() {
        web = new WebView(this);
        web.setBackgroundColor(getColor(R.color.paper));
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        web.addJavascriptInterface(new Bridge(), "Android");
        web.setWebViewClient(new Pages());
        web.setWebChromeClient(new Chrome());
        setContentView(web);
        ViewGroup page = (ViewGroup) web.getParent();
        page.setBackgroundColor(getColor(R.color.paper));
        if (Build.VERSION.SDK_INT >= 30) {
            // Newer Android draws apps behind the system bars. Keep the page between them and above the keyboard.
            getWindow().setDecorFitsSystemWindows(false);
            page.setOnApplyWindowInsetsListener((v, in) -> {
                Insets i = in.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                v.setPadding(i.left, i.top, i.right, i.bottom);
                return WindowInsets.CONSUMED;
            });
        }
        web.loadUrl(START);
    }

    @Override
    public void onConfigurationChanged(Configuration c) {
        super.onConfigurationChanged(c);
        web.evaluateJavascript("window.systemTheme && systemTheme()", null); // the phone changed light or dark
    }

    /** Colours the areas around the page to match it. */
    @SuppressWarnings("deprecation")
    private void paint(boolean dark) {
        int colour = dark ? 0xFF000000 : 0xFFFFFFFF;
        web.setBackgroundColor(colour);
        ((View) web.getParent()).setBackgroundColor(colour);
        Window w = getWindow();
        w.setStatusBarColor(colour);
        if (Build.VERSION.SDK_INT >= 27) w.setNavigationBarColor(colour);
        if (Build.VERSION.SDK_INT >= 30) {
            int light = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
            w.getInsetsController().setSystemBarsAppearance(dark ? 0 : light, light);
        } else {
            int light = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | (Build.VERSION.SDK_INT >= 27 ? View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR : 0);
            w.getDecorView().setSystemUiVisibility(dark ? 0 : light);
        }
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        if (web.canGoBack()) web.goBack(); else moveTaskToBack(true);
    }

    @Override
    protected void onDestroy() {
        web.destroy();
        super.onDestroy();
    }

    private static int version() {
        PackageInfo p = WebView.getCurrentWebViewPackage();
        if (p == null || p.versionName == null) return Integer.MAX_VALUE;
        String major = p.versionName.split("\\.")[0];
        return major.matches("\\d+") ? Integer.parseInt(major) : Integer.MAX_VALUE;
    }

    /** Before WebView 97 the search core (WebAssembly) only runs with the wider 'unsafe-eval' rule. Newer phones keep the narrow one. */
    private InputStream oldPage(InputStream in) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        try (in) {
            copy(in, out);
        }
        String page = new String(out.toByteArray(), StandardCharsets.UTF_8).replace("'wasm-unsafe-eval'", "'unsafe-eval'");
        return new ByteArrayInputStream(page.getBytes(StandardCharsets.UTF_8));
    }

    private class Pages extends WebViewClient {
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
            Uri u = r.getUrl();
            if (!HOST.equals(u.getHost())) return null;
            String path = String.valueOf(u.getPath()).substring(1);
            try {
                InputStream in = getAssets().open(path);
                if (path.equals("index.html") && version() < 97) in = oldPage(in);
                return new WebResourceResponse(TYPES.get(path.substring(path.lastIndexOf('.') + 1)), "utf-8", in);
            } catch (IOException e) {
                return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", null, null);
            }
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
            return !HOST.equals(r.getUrl().getHost()); // stay in the app
        }

        @Override
        public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
            // Android closed the page to free memory. Notes are saved, so open it again.
            ((ViewGroup) v.getParent()).removeView(v);
            v.destroy();
            open();
            return true;
        }
    }

    private class Chrome extends WebChromeClient {
        @Override
        public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> done, FileChooserParams p) {
            finishPick(null);
            picked = done;
            boolean image = p.getAcceptTypes().length > 0 && p.getAcceptTypes()[0].startsWith("image/");
            boolean video = p.getAcceptTypes().length > 0 && p.getAcceptTypes()[0].startsWith("video/");
            Intent get = new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType(image ? "image/*" : video ? "video/*" : "*/*");
            Intent choose = Intent.createChooser(get, null);
            if (image && Build.VERSION.SDK_INT >= 29) {
                try {
                    // The camera app needs a place for the photo.
                    ContentValues c = new ContentValues();
                    c.put(MediaStore.Images.Media.MIME_TYPE, "image/jpeg");
                    photo = getContentResolver().insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, c);
                    Intent camera = new Intent(MediaStore.ACTION_IMAGE_CAPTURE).putExtra(MediaStore.EXTRA_OUTPUT, photo)
                            .addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    if (photo != null) choose.putExtra(Intent.EXTRA_INITIAL_INTENTS, new Intent[] {camera});
                } catch (RuntimeException e) {
                    photo = null; // No shared storage: offer the gallery only.
                }
            }
            return start(choose, PICK) || finishPick(null);
        }

        @Override
        public void onPermissionRequest(PermissionRequest r) {
            boolean onlyMic = r.getResources().length == 1 && PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(r.getResources()[0]);
            if (!onlyMic || !HOST.equals(r.getOrigin().getHost())) {
                r.deny();
            } else if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                r.grant(r.getResources());
            } else {
                mic = r;
                requestPermissions(new String[] {Manifest.permission.RECORD_AUDIO}, MIC);
            }
        }
    }

    private boolean start(Intent i, int code) {
        try {
            startActivityForResult(i, code);
            return true;
        } catch (ActivityNotFoundException e) {
            return false;
        }
    }

    private boolean finishPick(Uri uri) {
        if (photo != null && !photo.equals(uri)) getContentResolver().delete(photo, null, null); // the empty place for the camera
        photo = null;
        if (picked != null) picked.onReceiveValue(uri == null ? null : new Uri[] {uri});
        picked = null;
        return true;
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] names, int[] results) {
        if (code != MIC || mic == null) return;
        if (results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED) mic.grant(mic.getResources()); else mic.deny();
        mic = null;
    }

    @Override
    protected void onActivityResult(int code, int result, Intent data) {
        Uri uri = data == null ? null : data.getData();
        if (code == PICK) finishPick(result != RESULT_OK ? null : uri != null ? uri : photo);
        if ((code == SAVE || code == SAVE_FILE) && result == RESULT_OK && uri != null) {
            String done = code == SAVE ? "backupDone" : "fileSaved";
            new Thread(() -> copyBackup(uri, done)).start();
        }
    }

    // ---- Backup: the page writes a private file in pieces, then the user chooses where the copy goes.
    private File backupFile() {
        return new File(getCacheDir(), "backup.json");
    }

    private void copyBackup(Uri to, String report) {
        boolean ok = false;
        try (InputStream in = new FileInputStream(backupFile()); OutputStream out = getContentResolver().openOutputStream(to, "wt")) {
            byte[] b = new byte[65536];
            for (int n; (n = in.read(b)) > 0; ) out.write(b, 0, n);
            ok = true;
        } catch (IOException | RuntimeException e) {
            android.util.Log.e("Notti", "Backup failed", e);
        }
        backupFile().delete();
        boolean done = ok;
        runOnUiThread(() -> web.evaluateJavascript(report + "(" + done + ")", null));
    }

    // ---- A copy of the notes in Documents/Notti. It stays when the app is removed.
    private File keepTemp() {
        return new File(getCacheDir(), "keep.tmp");
    }

    /** Old Android needs a permission for Documents. It is asked once, and the next copy uses it. */
    private boolean mayWrite() {
        if (Build.VERSION.SDK_INT >= 29 || checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE) == PackageManager.PERMISSION_GRANTED) return true;
        runOnUiThread(() -> requestPermissions(new String[] {Manifest.permission.WRITE_EXTERNAL_STORAGE}, STORE));
        return false;
    }

    private static String folderOf(String path) {
        int cut = path.lastIndexOf('/');
        return "Documents/Notti/" + (cut < 0 ? "" : path.substring(0, cut + 1));
    }

    private static boolean badPath(String path) {
        return path.startsWith("/") || ("/" + path + "/").contains("/../");
    }

    @SuppressWarnings("deprecation")
    private static File plainFile(String path) {
        return new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOCUMENTS), "Notti/" + path);
    }

    /** The file this installation wrote at `path`, or null. */
    private Uri ownFile(String path) {
        Uri all = MediaStore.Files.getContentUri("external");
        String name = path.substring(path.lastIndexOf('/') + 1);
        try (Cursor c = getContentResolver().query(all, new String[] {MediaStore.MediaColumns._ID},
                MediaStore.MediaColumns.RELATIVE_PATH + "=? AND " + MediaStore.MediaColumns.DISPLAY_NAME + "=?", new String[] {folderOf(path), name}, null)) {
            return c != null && c.moveToFirst() ? ContentUris.withAppendedId(all, c.getLong(0)) : null;
        }
    }

    private static void copy(InputStream in, OutputStream out) throws IOException {
        byte[] b = new byte[65536];
        for (int n; (n = in.read(b)) > 0; ) out.write(b, 0, n);
    }

    private void read(String picture, int id) {
        try {
            byte[] bytes = Base64.decode(picture, Base64.DEFAULT);
            Bitmap bitmap = BitmapFactory.decodeByteArray(bytes, 0, bytes.length);
            TextRecognizer reader = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS);
            reader.process(InputImage.fromBitmap(bitmap, 0))
                    .addOnSuccessListener(found -> answer(id, JSONObject.quote(found.getText())))
                    .addOnFailureListener(e -> {
                        android.util.Log.e("Notti", "Reading the photo failed", e);
                        answer(id, "null");
                    })
                    .addOnCompleteListener(done -> reader.close());
        } catch (RuntimeException e) {
            android.util.Log.e("Notti", "Reading the photo failed", e);
            answer(id, "null");
        }
    }

    private void answer(int id, String text) {
        if (!isDestroyed()) web.evaluateJavascript("textRead(" + id + "," + text + ")", null);
    }

    /** What the page can ask Android to do. */
    private class Bridge {
        /** Google does not allow sign-in inside an app's own web view, so it opens in the phone's browser. */
        @JavascriptInterface
        public void openSignIn(String url) {
            Uri u = Uri.parse(url);
            if (!"https".equals(u.getScheme())) return;
            try {
                startActivity(new Intent(Intent.ACTION_VIEW, u));
            } catch (ActivityNotFoundException e) {
                android.util.Log.e("Notti", "No browser for sign-in", e);
            }
        }

        /** The link the browser came back with, once. */
        @JavascriptInterface
        public String takeLink() {
            String out = link;
            link = null;
            return out;
        }

        @JavascriptInterface
        public void keepStart() {
            keepTemp().delete();
        }

        @JavascriptInterface
        public boolean keepPart(String part) {
            try (OutputStream out = new FileOutputStream(keepTemp(), true)) {
                out.write(part.getBytes(StandardCharsets.UTF_8));
                return true;
            } catch (IOException e) {
                return false;
            }
        }

        /** Puts what was collected at Documents/Notti/path. */
        @JavascriptInterface
        public boolean keepSave(String path) {
            if (badPath(path) || !mayWrite()) return false;
            try {
                if (!keepTemp().exists()) new FileOutputStream(keepTemp()).close();
                OutputStream to;
                if (Build.VERSION.SDK_INT >= 29) {
                    Uri at = ownFile(path);
                    if (at == null) {
                        ContentValues v = new ContentValues();
                        v.put(MediaStore.MediaColumns.DISPLAY_NAME, path.substring(path.lastIndexOf('/') + 1));
                        v.put(MediaStore.MediaColumns.RELATIVE_PATH, folderOf(path));
                        v.put(MediaStore.MediaColumns.MIME_TYPE, "application/octet-stream"); // keeps the ending as it is
                        at = getContentResolver().insert(MediaStore.Files.getContentUri("external"), v);
                    }
                    to = getContentResolver().openOutputStream(at, "wt");
                } else {
                    File f = plainFile(path);
                    f.getParentFile().mkdirs();
                    to = new FileOutputStream(f);
                }
                try (InputStream in = new FileInputStream(keepTemp()); OutputStream out = to) {
                    copy(in, out);
                }
                keepTemp().delete();
                return true;
            } catch (IOException | RuntimeException e) {
                android.util.Log.e("Notti", "Copy failed", e);
                return false;
            }
        }

        @JavascriptInterface
        public String keepRead(String path) {
            if (badPath(path) || !mayWrite()) return null;
            try {
                Uri at = Build.VERSION.SDK_INT >= 29 ? ownFile(path) : null;
                if (Build.VERSION.SDK_INT >= 29 ? at == null : !plainFile(path).exists()) return null;
                try (InputStream in = Build.VERSION.SDK_INT >= 29 ? getContentResolver().openInputStream(at) : new FileInputStream(plainFile(path))) {
                    ByteArrayOutputStream out = new ByteArrayOutputStream();
                    copy(in, out);
                    return new String(out.toByteArray(), StandardCharsets.UTF_8);
                }
            } catch (IOException | RuntimeException e) {
                return null;
            }
        }

        @JavascriptInterface
        public void keepDelete(String path) {
            if (badPath(path) || !mayWrite()) return;
            if (Build.VERSION.SDK_INT < 29) {
                plainFile(path).delete();
                return;
            }
            Uri at = ownFile(path);
            if (at != null) getContentResolver().delete(at, null, null);
        }

        /** The names directly in Documents/Notti, as a JSON list. */
        @JavascriptInterface
        public String keepList() {
            JSONArray names = new JSONArray();
            if (Build.VERSION.SDK_INT >= 29) {
                try (Cursor c = getContentResolver().query(MediaStore.Files.getContentUri("external"), new String[] {MediaStore.MediaColumns.DISPLAY_NAME},
                        MediaStore.MediaColumns.RELATIVE_PATH + "=?", new String[] {folderOf("")}, null)) {
                    while (c != null && c.moveToNext()) names.put(c.getString(0));
                }
            } else {
                String[] all = plainFile("").list();
                if (all != null) for (String n : all) names.put(n);
            }
            return names.toString();
        }

        /** Reads the words in a photo, on the phone. The answer goes to textRead(id, text), with null if it failed. */
        @JavascriptInterface
        public void readText(String picture, int id) {
            runOnUiThread(() -> read(picture, id));
        }

        @JavascriptInterface
        public boolean systemDark() {
            return (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
        }

        @JavascriptInterface
        public void theme(boolean dark) {
            runOnUiThread(() -> paint(dark));
        }

        @JavascriptInterface
        public void share(String title, String text) {
            Intent i = new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_SUBJECT, title).putExtra(Intent.EXTRA_TEXT, text);
            runOnUiThread(() -> startActivity(Intent.createChooser(i, null)));
        }

        /** Sends the file made with backupStart and bytesPart to another app. */
        @JavascriptInterface
        public void shareFile(String name, String type, String title) {
            File dir = new File(getCacheDir(), "share");
            File[] old = dir.listFiles();
            if (old != null) for (File f : old) f.delete();
            dir.mkdirs();
            File out = new File(dir, new File(name).getName());
            try (InputStream in = new FileInputStream(backupFile()); OutputStream to = new FileOutputStream(out)) {
                copy(in, to);
            } catch (IOException e) {
                android.util.Log.w("Notti", "Could not share", e);
                return;
            }
            Uri u = new Uri.Builder().scheme("content").authority(getPackageName() + ".share").appendPath(out.getName()).build();
            Intent i = new Intent(Intent.ACTION_SEND).setType(type).putExtra(Intent.EXTRA_SUBJECT, title).putExtra(Intent.EXTRA_STREAM, u).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            i.setClipData(ClipData.newRawUri(out.getName(), u));
            runOnUiThread(() -> startActivity(Intent.createChooser(i, null).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)));
        }

        @JavascriptInterface
        public void backupStart() {
            backupFile().delete();
        }

        @JavascriptInterface
        public boolean backupPart(String part) {
            try (OutputStream out = new FileOutputStream(backupFile(), true)) {
                out.write(part.getBytes(StandardCharsets.UTF_8));
                return true;
            } catch (IOException e) {
                return false;
            }
        }

        /** A piece of an attached file, as base64. */
        @JavascriptInterface
        public boolean bytesPart(String part) {
            try (OutputStream out = new FileOutputStream(backupFile(), true)) {
                out.write(Base64.decode(part, Base64.DEFAULT));
                return true;
            } catch (IOException | IllegalArgumentException e) {
                return false;
            }
        }

        @JavascriptInterface
        public void saveAs(String name) {
            Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("application/octet-stream").putExtra(Intent.EXTRA_TITLE, name);
            runOnUiThread(() -> start(i, SAVE_FILE));
        }

        /** Opens a web address in the browser. Only web addresses, never other kinds of links. */
        @JavascriptInterface
        public void openLink(String address) {
            Uri u = Uri.parse(address);
            if (!"https".equals(u.getScheme()) && !"http".equals(u.getScheme())) return;
            runOnUiThread(() -> {
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, u).addCategory(Intent.CATEGORY_BROWSABLE));
                } catch (ActivityNotFoundException e) {
                    android.util.Log.w("Notti", "No browser");
                }
            });
        }

        /** Android's print screen, where "Save as PDF" is one of the printers. */
        @JavascriptInterface
        public void print(String name) {
            runOnUiThread(() -> ((PrintManager) getSystemService(PRINT_SERVICE)).print(name, web.createPrintDocumentAdapter(name), null));
        }

        @JavascriptInterface
        public void backupSave(String name) {
            Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("application/json").putExtra(Intent.EXTRA_TITLE, name);
            runOnUiThread(() -> start(i, SAVE));
        }
    }
}
