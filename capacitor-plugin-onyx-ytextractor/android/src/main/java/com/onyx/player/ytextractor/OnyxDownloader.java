package com.onyx.player.ytextractor;

import org.schabi.newpipe.extractor.downloader.Downloader;
import org.schabi.newpipe.extractor.downloader.Request;
import org.schabi.newpipe.extractor.downloader.Response;
import org.schabi.newpipe.extractor.exceptions.ReCaptchaException;

import java.io.IOException;
import java.util.List;
import java.util.Map;
import java.util.concurrent.TimeUnit;

import okhttp3.OkHttpClient;
import okhttp3.RequestBody;
import okhttp3.ResponseBody;

/**
 * Compact OkHttp-backed {@link Downloader} for NewPipe Extractor.
 * Mirrors the structure of upstream's own test downloader, minus their
 * test-only rate-limiting wrapper. Presents a desktop Firefox User-Agent,
 * the same profile as yt-dlp on the desktop build.
 */
public final class OnyxDownloader extends Downloader {

    private static final String USER_AGENT =
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:140.0) Gecko/20100101 Firefox/140.0";

    private static OnyxDownloader instance;

    private final OkHttpClient client;

    private OnyxDownloader() {
        client = new OkHttpClient.Builder()
            .readTimeout(30, TimeUnit.SECONDS)
            .build();
    }

    public static synchronized OnyxDownloader getInstance() {
        if (instance == null) {
            instance = new OnyxDownloader();
        }
        return instance;
    }

    @Override
    public Response execute(final Request request) throws IOException, ReCaptchaException {
        final String url = request.url();
        final String httpMethod = request.httpMethod();
        final byte[] dataToSend = request.dataToSend();

        @SuppressWarnings("deprecation")
        final RequestBody requestBody = dataToSend != null ? RequestBody.create(null, dataToSend) : null;

        final okhttp3.Request.Builder requestBuilder = new okhttp3.Request.Builder()
            .method(httpMethod, requestBody)
            .url(url)
            .addHeader("User-Agent", USER_AGENT);

        for (Map.Entry<String, List<String>> entry : request.headers().entrySet()) {
            requestBuilder.removeHeader(entry.getKey());
            for (String value : entry.getValue()) {
                requestBuilder.addHeader(entry.getKey(), value);
            }
        }

        try (okhttp3.Response response = client.newCall(requestBuilder.build()).execute()) {
            if (response.code() == 429) {
                throw new ReCaptchaException("reCaptcha Challenge requested", url);
            }
            String body = null;
            final ResponseBody responseBody = response.body();
            if (responseBody != null) {
                body = responseBody.string();
            }
            final String latestUrl = response.request().url().toString();
            return new Response(response.code(), response.message(), response.headers().toMultimap(), body, latestUrl);
        }
    }
}
