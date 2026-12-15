# Serving Apollo video with nginx

The HLS example below covers the proposed legacy mission pilot. Apollo 15
uses a [separate MP4 collection](../README.md#apollo-15-media) at `/A15/`.
Its future video server must support cross-origin manifest reads, JSON and
MP4 content types and byte-range seeking. The sample location below does
not serve these paths.

Start the [Apollo 13 pilot](08-self-hosted-video.md#apollo-13-pilot) with
prepackaged static HLS on the existing InterServer machine. Do all encoding
offline. Serve files directly from the staged media tree. The first question
is how much outbound bandwidth remains during a synchronized event. Even if
every request hits the Linux page cache, each viewer still needs a copy.

## Current InterServer capacity

The November 28 invoice identifies the KVM Storage 3 Slices plan at
US$9/month. The [provider's three-slice table](https://www.interserver.net/vps/storage.html)
lists 2 CPU cores, 6 GB RAM, 3 TB SATA storage, 6 TB monthly transfer and a
shared 10 Gbps port. A read-only check on December 13, 2026 confirmed 2 vCPUs
(Xeon Platinum 8173M), 5.8 GiB RAM, 1.8 TiB available on the 3 TiB ext4
volume and about 192 million free inodes. Ubuntu nginx 1.24.0 was built with
HTTP/2, threads and gzip_static. The guest reports a rotational block device;
that does not measure the underlying storage's I/O.

Use the current VPS for the Apollo 13 pilot without upgrading it. Test warm
synchronized playback and cold scattered seeks separately on this shared
host. Two vCPUs leave limited room for TLS handshakes and cold reads if other
sites are busy. Do not raise worker count to compensate for an unmeasured
network limit. Keep the second view opt-in and YouTube available for rollback.
Use a video-capable CDN or another origin for larger events if the measured
capacity or the account's remaining transfer cannot cover the event.

## InterServer upgrade paths

### More vCPUs or more monthly transfer: add Storage VPS slices

[InterServer's published Storage VPS pricing](https://www.interserver.net/vps/storage.html),
checked December 13, 2026. All rows use the same advertised **shared** 10 Gbps
port.

| Slices | vCPUs | RAM | SATA | Monthly transfer | US$/month |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 3 (current) | 2 | 6 GB | 3 TB | 6 TB | $9 |
| 4 | 2 | 8 GB | 4 TB | 8 TB | $12 |
| 5 | 3 | 10 GB | 5 TB | 10 TB | $15 |
| 6 | 3 | 12 GB | 6 TB | 12 TB | $18 |
| 7 | 4 | 14 GB | 7 TB | 14 TB | $21 |
| 8 | 4 | 16 GB | 8 TB | 16 TB | $24 |

If CPU is the bottleneck, **5 slices** is the first upgrade that adds a
core; **7** doubles today's core count. If only the transfer allowance is
tight, pick the smallest tier that covers normal site traffic plus the
forecast event traffic. A larger quota does not raise the rate at which
segments reach viewers.

[Provider instructions](https://www.interserver.net/tips/i-need-more-spacebandwidthemail-accounts-etc/):
in [My InterServer](https://my.interserver.net/), select the VPS and choose
**Up/Downgrade VPS slices**. Use that option rather than buying disk space
alone. The previous upgrade on this instance required an outage. Before
approving a resize, verify the plan and price in the panel, confirm the
maintenance window and any filesystem work, and take a verified backup.
Afterward, verify CPU, RAM, free space, transfer allowance and the existing
sites before repeating the load test.

### Higher sustained outbound speed: separate delivery from the VPS

[InterServer explains](https://www.interserver.net/tips/shared-10-gbps-ports-on-vpss/)
that the VPS uplink is shared and throughput varies with other tenants and
the workload. No published in-place VPS upgrade was found that promises
more sustained Mbps. Before relying on the existing VPS for an event,
verify the outbound cap or shaping, transfer usage and overage policy for
this service, then measure HTTPS delivery from multiple off-host clients.

- **Britannia at home:** Test [sharing video delivery with Britannia](#sharing-video-delivery-with-britannia)
  for synchronized events before renting another machine.
- **A separate dedicated video origin:** InterServer sells
  [1 Gbps unmetered bare metal](https://www.interserver.net/dedicated/)
  (one listed 4-core Dallas example was US$63/month) and
  [10 Gbps unmetered bare metal](https://www.interserver.net/dedicated/10gbps.html)
  (one listed 12-core example was US$666/month). These are inventory
  examples, not quotes. Confirm usable egress, location, terms and disk
  layout for the actual build. Keep the existing sites on the VPS; size the
  separate origin for the packaged video and rollback copies. Ask about
  intermediate egress rates if the measured requirement falls between 1
  and 10 Gbps. A 10 Gbps physical port alone does not say what rate is sold.
- **An approved video CDN:** Keep the VPS as origin and use a CDN that
  permits HLS if occasional synchronized audiences are the problem. Verify
  first-viewer cache misses and origin load before relying on it; don't
  assume the current Cloudflare proxy is eligible for this traffic.

At the proposed 30% headroom, a 1 Gbps port has about **700 Mbps** of
budget before competing traffic: enough on paper for about 429 single
480p viewers, or 169 single high viewers. Five hundred viewers in one
high-quality pane require about **2.06 Gbps of payload**, so plan for at
least **3 Gbps** of measured sustained egress before other traffic, or
offload delivery. Use the current VPS for the pilot. Buy more slices only
for a measured CPU bottleneck or a confirmed transfer shortfall; use a
separate origin or CDN if throughput is the limit.

## Size the audience before tuning nginx

Measure sustained outbound throughput to external clients and subtract
peak competing traffic. As a pilot assumption, reserve another 30% of the
remainder for bursts, protocol overhead and variability. Replace that margin
with measured results. For example, 1 Gbps with no competing traffic leaves
700 Mbps under this rule. This is an illustration, not a measurement of
the shared port. The account's transfer limit and remaining balance still
need confirmation in the provider panel.

| Visible video per viewer | Mbps including one 128 kbps soundtrack | Viewers at 700 Mbps |
| --- | ---: | ---: |
| None | 0.128 | 5,468 |
| One 360p | 0.928 | 754 |
| One 480p | 1.628 | 429 |
| Two 480p | 3.128 | 223 |
| One high | 4.128 | 169 |
| High and 480p | 5.628 | 124 |
| Two high | 8.128 | 86 |

These are bandwidth ceilings using the proposal's average bitrates. For a
mixed audience, multiply each group's size by its rate and add the results.
For example, 200 single 480p viewers and 50 single high viewers need
532 Mbps, or about 239 GB per hour. All 250 on high would need 1,032 Mbps.
At the advertised 6 TB, the absolute ceiling before other services and
protocol overhead is about 3,230 viewer-hours of one high view or 1,640
viewer-hours of two high views. A one-hour event with 500 viewers on one
high view would use about 929 GB. Budget against the remaining account
transfer after existing sites, and do not treat that budget as proof that
the server can sustain the event's peak bitrate.

**Test segment deadlines.** A six-second 4 Mbps segment averages 3 MB.
If 100 viewers request it together, 300 MB takes at least 3.43 seconds
to send at 700 Mbps before audio or other traffic. Measure the largest
actual segments across simultaneous cameras. Averages can hide a launch
scene that exhausts the playback buffer.

## Sharing video delivery with Britannia

Keep the release manifest, continuous audio and a complete video copy on
InterServer. Start by offering Britannia only to viewers following a
synchronized event. Many viewers can reuse the same few segments from RAM,
but each copy still consumes upload bandwidth. Leave scattered historical
playback on the VPS until the single spinning disk passes a cold seek test.

### Budget each host separately

Measure sustained HTTPS upload from home to off-site clients. Subtract
peak household upload and apply the same 30% reserve. If the full 2.5 Gbps
were available upstream with no competing traffic, that would leave
1,750 Mbps for video alone. The following ceilings assume one camera and
exclude audio because it stays on the VPS.

| Home video budget | One 480p at 1.5 Mbps | One high at 4 Mbps |
| ---: | ---: | ---: |
| 350 Mbps | 233 | 87 |
| 700 Mbps | 466 | 175 |
| 1,750 Mbps | 1,166 | 437 |

For example, send 150 of 250 single high views to Britannia. Home serves
600 Mbps and the VPS serves 400 Mbps of video plus 32 Mbps of audio for
everyone. That saves about 270 GB of VPS transfer per hour. If home drops
out, full quality would require 1,032 Mbps on the VPS. Switching the 150
affected viewers to 480p brings that down to 657 Mbps. With a tested
700 Mbps VPS budget this fits on average. Test the simultaneous reconnect
burst before relying on it. Count extra cameras separately.

### Route viewers directly

1. Confirm ISP hosting terms, inbound reachability and willingness to make
   the home IP public. Use a separate DNS-only HTTPS hostname with a valid
   certificate. Isolate the web service and mount only published video
   releases read-only. Keep Unraid management, shares, masters and unfinished
   staging files private.
2. Publish identical versioned video paths on both hosts. Verify checksums,
   relative playlist URLs, CORS, MIME types and ranges on each before
   enabling the release. Relative URLs keep segment traffic on the selected
   host. Proxying home video through the VPS would still spend VPS egress.
3. Put a home traffic percentage in the revalidated mission configuration,
   initially zero. Assign each eligible browser a stable random percentile
   for the session and use the selected video base URL across both panes
   and rendition changes. Start small and watch actual Mbps on both hosts.
   A percentage controls expected viewer count, not peak traffic.
4. On timeout or error, stop home requests for that session. Retry the same
   release on the VPS at the current GET with one lower-quality pane.
   Stagger retries and keep audio running. Set the home share to zero for
   new assignments during an outage. If even one reduced view exceeds the
   remaining budget across affected sessions, continue audio with the
   dashboard and offer the existing YouTube switch.

### Find the single-disk limit

Compare a warmed launch replay with unrelated, previously unread GETs and
rapid camera changes. For 150 viewers on high, six-second segments mean
about 25 video segment requests per second on average. If every request
misses cache, that is about 75 MB/s of reads spread across the disk.
Segment requests do not map one-to-one to disk operations. Measure disk
queue depth, read latency and throughput alongside the player deadlines
below. Repeat with normal array activity and after disk spin-up if enabled.

Cap the home share at the largest mix that passes both delivery and outage
tests. If only the warm replay passes, pre-read the event footage, route
manual seeks back to the VPS and test that transition. If cold reads still
cause stalls, try an SSD copy of the event or leave home delivery disabled.

## Package for repeatable delivery

- Start with six-second fragmented MP4 segments, aligned across renditions
  with independent video starts. Measure seek delay and bytes discarded on
  camera switches before trying shorter segments. Set playlist bandwidth
  from measured peaks. Follow [Apple's HLS guidance, sections 7–10](https://developer.apple.com/streaming/hls-authoring-specification-for-apple-devices.html).
- Keep audio continuous across cuts. At six seconds per segment, 718 hours
  of audio alone makes about 431,000 files. Check free inodes with `df -i`
  and split by mission and recording. If file count or sync time becomes
  expensive, benchmark [HLS byte ranges](https://www.rfc-editor.org/rfc/rfc8216#section-4.3.2.2)
  within larger files, including seeks and recovery on mobile.
- Use a distinct release directory for every change, including playlist
  corrections. Keep the current release pointer outside this tree in the
  app configuration and revalidate it on use. Upload segments first, then
  playlists, then switch the pointer. Retain old releases for active sessions
  and rollback. [Immutable caching](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Cache-Control#immutable)
  helps repeat visits and seeks. It cannot absorb a crowd's first download.

## Candidate nginx configuration

This example assumes approval for a DNS-only video hostname and a valid
certificate. Keep existing media routing unchanged until the delivery
decision in [Storage and delivery](08-self-hosted-video.md#storage-and-delivery)
is settled. Check whether the same files would also be reachable through
the Cloudflare-proxied media host before publishing.

Include this in the existing `http` context. Adapt paths and retain the
host's TLS and security settings. This listener uses the syntax for the
installed nginx 1.24.0. On nginx 1.25.1 and later use `listen 443 ssl;` and
`http2 on;` per the [HTTP/2 module documentation](https://nginx.org/en/docs/http/ngx_http_v2_module.html).
The packaging convention uses simple filenames such as `init.m4a`,
`init.mp4` and `seg-0001.m4s`. The location excludes other paths.

```nginx
log_format apollo_hls '$time_iso8601 $uri $status $body_bytes_sent '
                      '$request_time $server_protocol $connection_requests';

server {
    listen 443 ssl http2;
    server_name video.apolloinrealtime.org;
    ssl_certificate     /etc/letsencrypt/live/video.apolloinrealtime.org/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/video.apolloinrealtime.org/privkey.pem;
    root /var/www/html/media.apolloinrealtime.org;
    access_log /var/log/nginx/apollo-hls.log apollo_hls buffer=32k flush=5s;

    location / { return 404; }

    location ~ ^/A(11|13|17)/video/v[0-9]+/([A-Za-z0-9_-]+/)*[A-Za-z0-9_-]+\.(m3u8|m4s|mp4|m4a|json)$ {
        types {
            application/vnd.apple.mpegurl m3u8;
            video/iso.segment             m4s;
            video/mp4                     mp4;
            audio/mp4                     m4a;
            application/json              json;
        }
        sendfile on;
        tcp_nopush on;
        open_file_cache max=1024 inactive=60s;
        open_file_cache_valid 60s;
        open_file_cache_min_uses 2;
        open_file_cache_errors off;

        gzip on;
        gzip_types application/vnd.apple.mpegurl application/json;
        gzip_min_length 1;
        gzip_vary on;

        add_header Access-Control-Allow-Origin "*" always;
        add_header Access-Control-Expose-Headers "Content-Range, Accept-Ranges" always;
        add_header Cache-Control "public, max-age=31536000, immutable";
        try_files $uri =404;
    }
}
```

- [Gzip](https://nginx.org/en/docs/http/ngx_http_gzip_module.html) covers
  playlists and metadata. Keep compressed audio and video out of the gzip
  list. If playlist compression consumes measurable CPU, generate gzip
  copies offline and test [gzip_static](https://nginx.org/en/docs/http/ngx_http_gzip_static_module.html).
- This assumes public, credential-free GET/HEAD requests with at most a
  [single byte range](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Range#single_byte_ranges_and_cors-safelisted_requests).
  Check [header inheritance](https://nginx.org/en/docs/http/ngx_http_headers_module.html#add_header)
  because local headers can suppress inherited ones. Keep `always` off the
  immutable header so errors do not acquire a year of freshness.
- [Buffered logs](https://nginx.org/en/docs/http/ngx_http_log_module.html#access_log)
  record segment timing and bytes. Configure rotation. Group by rendition,
  status and time window. Count canceled seeks separately from server errors.

## Tune against the actual machine

1. Inspect `nginx -V` and review `nginx -T` privately for compiled modules,
   inherited rules, duplicate hosts and existing limits. Record CPU quota,
   RAM, disk type, free space, inodes and outbound link limits. On systemd
   check `systemctl show nginx -p LimitNOFILE` and the live worker limits
   in `/proc/<worker-pid>/limits`.
2. Start with [worker_processes auto](https://nginx.org/en/docs/ngx_core_module.html#worker_processes)
   if it matches available cores. Size `worker_connections` in the existing
   `events` block from observed concurrent sockets across all sites. Leave
   file descriptor room per worker for sockets, active files, logs and the
   file cache. HTTP/2 can carry many requests over one socket.
3. The [open file cache](https://nginx.org/en/docs/http/ngx_http_core_module.html#open_file_cache)
   saves file opens and metadata lookups. Linux caches file contents.
   Compare cache on and off for synchronized and scattered seeks. Treat
   `sendfile` and `tcp_nopush` as candidates to benchmark over real TLS.
   If cold reads stall workers, test [aio threads](https://nginx.org/en/docs/http/ngx_http_core_module.html#aio)
   on a build with thread support. Avoid adding a proxy cache for local files.
4. If outbound traffic saturates first, reduce the default rendition for
   small panes, bound preloading and keep a second camera opt-in. If measured
   demand still exceeds capacity, increase delivery bandwidth or use a
   video-capable CDN. More workers cannot increase the port speed.

## Pilot checks and rollback

Run `nginx -t` with the complete configuration before any approved reload.
On an isolated pilot, substitute real release paths and check from off-host.

```sh
base=https://video.apolloinrealtime.org/A13/video/v1
curl --http2 --compressed -sS -D - -o /dev/null "$base/master.m3u8"
curl --http2 -sS -D - -o /dev/null -H 'Origin: https://apolloinrealtime.org' \
  -r 0-9 "$base/480p/seg-0001.m4s"
curl -sS -D - -o /dev/null "$base/missing.m4s"
```

Expect a gzip playlist, a 206 with ten bytes and the correct Content-Range,
and a 404 without immutable caching. Check CORS on all three. Confirm the
player can load audio and both camera views from the application origin.

Use external load generators with enough aggregate bandwidth. Ramp through
10, 50, 100 and then the forecast audience only while headroom remains.
Replay actual segment schedules including startup buffering. Compare a
synchronized launch, scattered GETs, repeated seeks and two-camera playback.
Use previously unread footage for cold tests. Leave the shared host's caches
intact. Track outbound Mbps, CPU, disk latency, worker file descriptors,
HTTP errors, p95/p99 segment times and real player stalls. Watch existing
photo and MOCR response times against an idle baseline.

A proposed initial target is p95 segment delivery below half the segment
duration and p99 below its full duration, with no sustained stalls, audio
interruptions or regression on other sites. Stop ramping if these fail.
Record the largest passing audience and traffic mix. Keep the mission's
YouTube fallback available and restore the prior configuration if needed.
