package woyou.aidlservice.jiuiv5;

import android.app.Service;
import android.graphics.Bitmap;
import android.os.IBinder;
import android.os.RemoteException;
import android.util.Base64;
import android.util.Log;

import com.sunmi.peripheral.printer.InnerLcdCallback;
import com.sunmi.peripheral.printer.InnerResultCallback;
import com.sunmi.peripheral.printer.InnerTaxCallback;
import com.sunmi.peripheral.printer.SunmiPrinterService;
import com.sunmi.peripheral.printer.TransBean;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.FileReader;
import java.nio.charset.StandardCharsets;

/** SUNMI's verified IWoyouService AIDL surface, implemented for a virtual 58 mm printer. */
public final class VirtualPrinterService extends Service {
    private static final String TAG = "SunmiVirtualPrinter";
    private static final String EVENT_FILE = "print-events.jsonl";
    private final IBinder binder = new PrinterBinder();
    private long sequence;
    private int alignment = 0;
    private float fontSize = 30f;
    private boolean bold;
    private boolean underline;
    private boolean doubleWidth;
    private boolean doubleHeight;

    @Override
    public void onCreate() {
        super.onCreate();
        sequence = getSharedPreferences("printer", MODE_PRIVATE).getLong("sequence", 0L);
        File events = new File(getFilesDir(), EVENT_FILE);
        if (events.exists()) {
            try (BufferedReader reader = new BufferedReader(new FileReader(events))) {
                String line;
                long max = sequence;
                while ((line = reader.readLine()) != null) {
                    try {
                        max = Math.max(max, new JSONObject(line).optLong("seq", 0L));
                    } catch (Exception ignored) { }
                }
                sequence = max;
            } catch (Exception e) {
                Log.w(TAG, "Could not read the previous print sequence", e);
            }
        }
    }

    @Override
    public IBinder onBind(android.content.Intent intent) {
        return binder;
    }

    private synchronized void emit(String type, JSONObject payload) {
        try {
            JSONObject event = new JSONObject();
            event.put("seq", ++sequence);
            event.put("at", System.currentTimeMillis());
            event.put("type", type);
            event.put("align", alignment == 1 ? "center" : alignment == 2 ? "right" : "left");
            event.put("fontSize", fontSize);
            event.put("bold", bold);
            event.put("underline", underline);
            event.put("doubleWidth", doubleWidth);
            event.put("doubleHeight", doubleHeight);
            if (payload != null) {
                JSONArray names = payload.names();
                if (names != null) {
                    for (int i = 0; i < names.length(); i++) {
                        String key = names.getString(i);
                        event.put(key, payload.get(key));
                    }
                }
            }
            try (FileOutputStream stream = openFileOutput(EVENT_FILE, MODE_APPEND)) {
                stream.write((event.toString() + "\n").getBytes(StandardCharsets.UTF_8));
            }
            getSharedPreferences("printer", MODE_PRIVATE).edit().putLong("sequence", sequence).apply();
        } catch (Exception e) {
            Log.e(TAG, "Unable to save a virtual print operation", e);
        }
    }

    private JSONObject payload(String key, Object value) {
        JSONObject json = new JSONObject();
        try { json.put(key, value); } catch (Exception ignored) { }
        return json;
    }

    private void ok(InnerResultCallback callback) throws RemoteException {
        if (callback != null) callback.onRunResult(true);
    }

    private void lcdOk(InnerLcdCallback callback) throws RemoteException {
        if (callback != null) callback.onRunResult(true);
    }

    private void printBitmap(Bitmap bitmap, String type) {
        if (bitmap == null) return;
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        bitmap.compress(Bitmap.CompressFormat.PNG, 100, bytes);
        JSONObject data = payload("image", Base64.encodeToString(bytes.toByteArray(), Base64.NO_WRAP));
        try {
            data.put("width", bitmap.getWidth());
            data.put("height", bitmap.getHeight());
            if (type != null) data.put("variant", type);
        } catch (Exception ignored) { }
        emit("image", data);
    }

    private final class PrinterBinder extends SunmiPrinterService.Stub {
        @Override public void updateFirmware() { }
        @Override public int getFirmwareStatus() { return 0; }
        @Override public String getServiceVersion() { return "1.0.0-virtual"; }
        @Override public void printerInit(InnerResultCallback callback) throws RemoteException { ok(callback); }
        @Override public void printerSelfChecking(InnerResultCallback callback) throws RemoteException { ok(callback); }
        @Override public String getPrinterSerialNo() { return "VIRTUAL-SUNMI-V2S"; }
        @Override public String getPrinterVersion() { return "Virtual printer 1.0"; }
        @Override public String getPrinterModal() { return "SUNMI V2s Virtual Printer"; }
        @Override public void getPrintedLength(InnerResultCallback callback) throws RemoteException {
            if (callback != null) {
                callback.onReturnString("0");
                callback.onRunResult(true);
            }
        }
        @Override public void lineWrap(int lines, InnerResultCallback callback) throws RemoteException {
            emit("text", payload("text", "\n".repeat(Math.max(0, Math.min(lines, 50)))));
            ok(callback);
        }
        @Override public void sendRAWData(byte[] data, InnerResultCallback callback) throws RemoteException {
            emit("raw", payload("data", Base64.encodeToString(data == null ? new byte[0] : data, Base64.NO_WRAP)));
            ok(callback);
        }
        @Override public void setAlignment(int value, InnerResultCallback callback) throws RemoteException {
            alignment = value;
            ok(callback);
        }
        @Override public void setFontName(String name, InnerResultCallback callback) throws RemoteException { ok(callback); }
        @Override public void setFontSize(float size, InnerResultCallback callback) throws RemoteException {
            fontSize = size;
            ok(callback);
        }
        @Override public void printText(String text, InnerResultCallback callback) throws RemoteException {
            emit("text", payload("text", text == null ? "" : text));
            ok(callback);
        }
        @Override public void printTextWithFont(String text, String typeface, float size, InnerResultCallback callback) throws RemoteException {
            JSONObject data = payload("text", text == null ? "" : text);
            try { data.put("typeface", typeface == null ? "" : typeface); data.put("fontSize", size); } catch (Exception ignored) { }
            emit("text", data);
            ok(callback);
        }
        @Override public void printColumnsText(String[] texts, int[] widths, int[] aligns, InnerResultCallback callback) throws RemoteException {
            emit("columns", payload("columns", columns(texts, widths, aligns)));
            ok(callback);
        }
        @Override public void printBitmap(Bitmap bitmap, InnerResultCallback callback) throws RemoteException { VirtualPrinterService.this.printBitmap(bitmap, null); ok(callback); }
        @Override public void printBarCode(String text, int symbology, int height, int width, int textPosition, InnerResultCallback callback) throws RemoteException {
            JSONObject data = payload("text", text == null ? "" : text);
            try { data.put("symbology", symbology); data.put("height", height); data.put("width", width); data.put("textPosition", textPosition); } catch (Exception ignored) { }
            emit("barcode", data);
            ok(callback);
        }
        @Override public void printQRCode(String text, int moduleSize, int errorLevel, InnerResultCallback callback) throws RemoteException {
            JSONObject data = payload("text", text == null ? "" : text);
            try { data.put("moduleSize", moduleSize); data.put("errorLevel", errorLevel); } catch (Exception ignored) { }
            emit("qr", data);
            ok(callback);
        }
        @Override public void printOriginalText(String text, InnerResultCallback callback) throws RemoteException {
            emit("text", payload("text", text == null ? "" : text));
            ok(callback);
        }
        @Override public void commitPrint(TransBean[] beans, InnerResultCallback callback) throws RemoteException {
            if (beans != null) {
                for (TransBean bean : beans) {
                    if (bean == null) continue;
                    if (bean.getText() != null) emit("text", payload("text", bean.getText()));
                    if (bean.getData() != null && bean.getData().length > 0) emit("raw", payload("data", Base64.encodeToString(bean.getData(), Base64.NO_WRAP)));
                }
            }
            ok(callback);
        }
        @Override public void commitPrinterBuffer() { }
        @Override public void cutPaper(InnerResultCallback callback) throws RemoteException { emit("cut", null); ok(callback); }
        @Override public int getCutPaperTimes() { return 0; }
        @Override public void openDrawer(InnerResultCallback callback) throws RemoteException { emit("drawer", null); ok(callback); }
        @Override public int getOpenDrawerTimes() { return 0; }
        @Override public void enterPrinterBuffer(boolean clean) { }
        @Override public void exitPrinterBuffer(boolean commit) { }
        @Override public void tax(byte[] data, InnerTaxCallback callback) throws RemoteException { if (callback != null) callback.onDataResult(new byte[0]); }
        @Override public void getPrinterFactory(InnerResultCallback callback) throws RemoteException {
            if (callback != null) { callback.onReturnString("Virtual SUNMI"); callback.onRunResult(true); }
        }
        @Override public void clearBuffer() { }
        @Override public void commitPrinterBufferWithCallback(InnerResultCallback callback) throws RemoteException { ok(callback); }
        @Override public void exitPrinterBufferWithCallback(boolean commit, InnerResultCallback callback) throws RemoteException { ok(callback); }
        @Override public void printColumnsString(String[] texts, int[] widths, int[] aligns, InnerResultCallback callback) throws RemoteException {
            emit("columns", payload("columns", columns(texts, widths, aligns)));
            ok(callback);
        }
        @Override public int updatePrinterState() { return 1; }
        @Override public void sendLCDCommand(int command) { }
        @Override public void sendLCDString(String text, InnerLcdCallback callback) throws RemoteException { lcdOk(callback); }
        @Override public void sendLCDBitmap(Bitmap bitmap, InnerLcdCallback callback) throws RemoteException { lcdOk(callback); }
        @Override public int getPrinterMode() { return 0; }
        @Override public int getPrinterBBMDistance() { return 0; }
        @Override public void printBitmapCustom(Bitmap bitmap, int type, InnerResultCallback callback) throws RemoteException { VirtualPrinterService.this.printBitmap(bitmap, "custom-" + type); ok(callback); }
        @Override public int getForcedDouble() { return 0; }
        @Override public boolean isForcedAntiWhite() { return false; }
        @Override public boolean isForcedBold() { return false; }
        @Override public boolean isForcedUnderline() { return false; }
        @Override public int getForcedRowHeight() { return 0; }
        @Override public int getFontName() { return 0; }
        @Override public void sendLCDDoubleString(String first, String second, InnerLcdCallback callback) throws RemoteException { lcdOk(callback); }
        @Override public int getPrinterPaper() { return 0; }
        @Override public boolean getDrawerStatus() { return false; }
        @Override public void sendLCDFillString(String text, int size, boolean fill, InnerLcdCallback callback) throws RemoteException { lcdOk(callback); }
        @Override public void sendLCDMultiString(String[] texts, int[] sizes, InnerLcdCallback callback) throws RemoteException { lcdOk(callback); }
        @Override public int getPrinterDensity() { return 0; }
        @Override public void print2DCode(String text, int symbology, int moduleSize, int errorLevel, InnerResultCallback callback) throws RemoteException {
            JSONObject data = payload("text", text == null ? "" : text);
            try { data.put("symbology", symbology); data.put("moduleSize", moduleSize); data.put("errorLevel", errorLevel); } catch (Exception ignored) { }
            emit("qr", data);
            ok(callback);
        }
        @Override public void autoOutPaper(InnerResultCallback callback) throws RemoteException { emit("cut", null); ok(callback); }
        @Override public void setPrinterStyle(int key, int value) {
            boolean enabled = value == 1;
            if (key == 1000) doubleWidth = enabled;
            if (key == 1001) doubleHeight = enabled;
            if (key == 1002) bold = enabled;
            if (key == 1003) underline = enabled;
        }
        @Override public void labelLocate() { }
        @Override public void labelOutput() { }
        @Override public void sendLCDDigital(String text, InnerLcdCallback callback) throws RemoteException { lcdOk(callback); }
    }

    private JSONArray columns(String[] texts, int[] widths, int[] aligns) {
        JSONArray result = new JSONArray();
        if (texts == null) return result;
        for (int i = 0; i < texts.length; i++) {
            JSONObject column = new JSONObject();
            try {
                column.put("text", texts[i] == null ? "" : texts[i]);
                column.put("width", widths != null && i < widths.length ? widths[i] : 1);
                int a = aligns != null && i < aligns.length ? aligns[i] : 0;
                column.put("align", a == 1 ? "center" : a == 2 ? "right" : "left");
                result.put(column);
            } catch (Exception ignored) { }
        }
        return result;
    }
}
