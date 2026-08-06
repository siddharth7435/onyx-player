package com.onyx.player.ytextractor;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.schabi.newpipe.extractor.NewPipe;
import org.schabi.newpipe.extractor.localization.Localization;
import org.schabi.newpipe.extractor.stream.AudioStream;
import org.schabi.newpipe.extractor.stream.StreamInfo;

import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * ONYX on-device extractor for Android — the phone itself talks to YouTube,
 * exactly like the desktop app's yt-dlp does. No public relay servers, no
 * rate-limit waves, no third-party mirrors. Engine: NewPipe Extractor.
 *
 * Extraction runs on a background executor (network I/O must never touch
 * the Android main thread). All failures reject the call — the JS side
 * then falls back to the web resolver ladder automatically.
 */
@CapacitorPlugin(name = "OnyxYtExtractor")
public class OnyxYtExtractorPlugin extends Plugin {

    private final ExecutorService io = Executors.newCachedThreadPool();
    private volatile boolean initialized = false;

    private void ensureInit() {
        if (!initialized) {
            synchronized (this) {
                if (!initialized) {
                    NewPipe.init(OnyxDownloader.getInstance(), new Localization("en", "US"));
                    initialized = true;
                }
            }
        }
    }

    @PluginMethod
    public void ping(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("engine", "newpipe-extractor");
        call.resolve(ret);
    }

    @PluginMethod
    public void resolve(PluginCall call) {
        final String id = call.getString("id");
        if (id == null || id.isEmpty()) {
            call.reject("missing video id");
            return;
        }
        io.execute(() -> {
            try {
                ensureInit();
                final StreamInfo info = StreamInfo.getInfo("https://www.youtube.com/watch?v=" + id);
                final List<AudioStream> raw = info.getAudioStreams();
                if (raw == null || raw.isEmpty()) {
                    call.reject("no audio streams");
                    return;
                }
                final List<AudioStream> streams = new ArrayList<>(raw);
                streams.removeIf(s -> s.getContent() == null || s.getContent().isEmpty());
                streams.sort((a, b) -> Integer.compare(b.getAverageBitrate(), a.getAverageBitrate()));
                if (streams.isEmpty()) {
                    call.reject("no playable audio streams");
                    return;
                }
                final JSObject ret = new JSObject();
                ret.put("title", info.getName());
                ret.put("duration", info.getDuration());
                final JSArray arr = new JSArray();
                for (AudioStream s : streams.subList(0, Math.min(3, streams.size()))) {
                    final JSObject o = new JSObject();
                    o.put("url", s.getContent());
                    o.put("codec", s.getFormat() != null ? s.getFormat().mimeType : "audio/webm");
                    o.put("abr", s.getAverageBitrate());
                    arr.put(o);
                }
                ret.put("streams", arr);
                call.resolve(ret);
            } catch (Throwable t) {
                call.reject("extractor: " + (t.getMessage() != null ? t.getMessage() : t.getClass().getSimpleName()));
            }
        });
    }
}
