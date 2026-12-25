import unittest
from datetime import datetime, timedelta, timezone
from scripts.collect_app_updates import parse_product_discovery_feed, merge_source_observations, retained_events

CHANNEL="UCJseBI5X3K2D59uPGUMuJlg"
SOURCE={"id":"tapnow-youtube","url":"https://www.youtube.com/feeds/videos.xml?channel_id=UCJseBI5X3K2D59uPGUMuJlg"}
NOW=datetime(2026,12,18,tzinfo=timezone.utc)


def feed(title,day="2026-12-17",channel=CHANNEL):
    return f"""<feed xmlns="http://www.w3.org/2005/Atom" xmlns:yt="http://www.youtube.com/xml/schemas/2015">
    <yt:channelId>{CHANNEL}</yt:channelId><entry><yt:channelId>{channel}</yt:channelId>
    <yt:videoId>abc123_DEF4</yt:videoId><title>{title}</title>
    <published>{day}T12:00:00Z</published><updated>2026-12-18T00:00:00Z</updated></entry></feed>""".encode()


class TapNowVideoTest(unittest.TestCase):
    def test_official_demo(self):
        for title in ("SeedAudio 1.5","CreativeOS 2.0","Animation Studio","HappyWan Prime","Kling 4.5 Preview",
                      "Seedance 2.5", "Seedream 5.5", "可灵 3.0", "Seed_Audio 1.5", "KlingAI 3"):
            with self.subTest(title=title):
                rows=parse_product_discovery_feed(feed(title),SOURCE,NOW)
                events={}
                entries,_,_=merge_source_observations(SOURCE,{}, {},rows,events,NOW)
                merge_source_observations(SOURCE,{},entries,rows,events,NOW+timedelta(hours=6))
                event,=events.values()
                self.assertEqual(event["sourceUrl"],"https://www.youtube.com/watch?v=abc123_DEF4")
                self.assertEqual(event["videoPublishedAt"],"2026-12-17T12:00:00+00:00")
                self.assertIsNone(event["releaseDate"])
                self.assertNotIn("reportPublishedAt",event)
                self.assertFalse(retained_events({"events":[event]},NOW+timedelta(days=8)))

    def test_exclusions(self):
        for raw in (feed("CreativeOS",channel="other"),feed("SeedAudio","2026-12-01"),
                    feed("Animation Studio","2026-12-19"),feed("Kling Giveaway"),feed("Travel diary"),
                    feed("Sparkling water"),feed("Seedance contest"),feed("Seedream discount")):
            self.assertFalse(parse_product_discovery_feed(raw,SOURCE,NOW))
        with self.assertRaises(ValueError):
            parse_product_discovery_feed(feed("CreativeOS").replace(CHANNEL.encode(),b"wrong"),SOURCE,NOW)

    def test_configured_collection(self):
        import json
        from scripts.collect_app_updates import ROOT, collect
        config=json.loads((ROOT/"config/app-update-sources.json").read_text(encoding="utf-8"))
        spec=next(s for s in config["sources"] if s["id"]==SOURCE["id"])
        result=collect({"sources":[spec]}, {}, NOW,
                       fetcher=lambda s:parse_product_discovery_feed(feed("SeedAudio 1.5"),s,NOW))
        event,=result["events"]
        self.assertEqual(event["kind"],"first-party-product-video")
        self.assertEqual(event["sourceId"],"tapnow-youtube")
        self.assertEqual(result["sources"][0]["status"],"observed")

    def test_live_channel_prefix(self):
        # YouTube omits UC at feed level but retains it in entries.
        raw=feed("GPT 6.3 Astra on TapNow | From Code to Video")
        short=raw.replace(CHANNEL.encode(),CHANNEL[2:].encode(),1)
        self.assertEqual(len(parse_product_discovery_feed(short,SOURCE,NOW)),1)
        self.assertFalse(parse_product_discovery_feed(short.replace(CHANNEL.encode(),CHANNEL[2:].encode()),SOURCE,NOW))

    def test_bilibili(self):
        import json
        from scripts.collect_app_updates import ROOT, collect
        specs=json.loads((ROOT/"config/app-update-sources.json").read_text(encoding="utf-8"))
        spec=next(s for s in specs["sources"] if s["id"]=="tapnow-bilibili")
        item="""<item><title>可灵 3.0 工作流</title>
        <link>https://www.bilibili.com/video/BV1234567890/?from=rss</link>
        <pubDate>Thu, 17 Dec 2026 12:00:00 +0800</pubDate></item>"""
        raw=("<rss><channel><link>https://space.bilibili.com/492667734</link>"+item*2+"</channel></rss>").encode()
        def parse(data):
            return parse_product_discovery_feed(data,spec,NOW)
        with self.assertRaises(ValueError):
            parse(raw.replace(b"492667734",b"999"))
        for key,value in [(b"17 Dec",b"01 Dec"),(b"17 Dec",b"19 Dec"),(b"www.bilibili.com",b"example.org"),(b"BV123",b"bad")]:
            self.assertFalse(parse(raw.replace(key,value)))
        result=collect({"sources":[spec]}, {}, NOW,fetcher=lambda s:parse(raw))
        event,=result["events"]
        self.assertEqual(event["sourceUrl"],"https://www.bilibili.com/video/BV1234567890/")
        self.assertEqual(event["videoPublishedAt"],"2026-12-17T12:00:00+08:00")
        self.assertIsNone(event["releaseDate"])


class OfficialChannelTest(unittest.TestCase):
    def test_other_channels_keep_only_launch_headlines(self):
        from scripts.collect_app_updates import OFFICIAL_VIDEO_CHANNELS, PRODUCT_DISCOVERY_FEEDS, launch_video_title
        for title in ("Seedance 2.6 Flash is now live on Flova!","Nano Banana 3 is live on Runway","Muse 2 on Pika",
                      "Introducing Anime Studio | Unlimited for up to 14 Days","Seedance 2.6 Has Arrived on PixVerse!"):
            self.assertTrue(launch_video_title(title),title)
        for title in ("How To Make Insane AI Anime Using Kling 4.5","How ZOOMIES Was Made with PixVerse V7 | Behind the Scenes",
                      "2nd Creation Challenge — Meet the Winners","A K-Pop Music Video Made with PixVerse V7"):
            self.assertFalse(launch_video_title(title),title)
        channel=OFFICIAL_VIDEO_CHANNELS["pika-youtube"]
        source={"id":"pika-youtube","url":PRODUCT_DISCOVERY_FEEDS["pika-youtube"]}
        raw=feed("Seedance 2.6 on Pika",channel=channel).replace(CHANNEL.encode(),channel.encode())
        self.assertEqual(len(parse_product_discovery_feed(raw,source,NOW)),1)
        with self.assertRaises(ValueError):
            parse_product_discovery_feed(feed("Seedance 2.6 on Pika"),source,NOW)

    def test_a_youtube_outage_is_not_retried_for_every_channel(self):
        import io, urllib.error, urllib.request
        from scripts import collect_app_updates as apps
        calls=[]
        class Down:
            def open(self,req,timeout):
                calls.append(req.full_url)
                raise urllib.error.HTTPError(req.full_url,503,"Service Unavailable",{},io.BytesIO())
        class Up:
            def open(self,req,timeout):
                return "ok"
        req=urllib.request.Request("https://www.youtube.com/feeds/videos.xml?channel_id=x")
        apps.YOUTUBE_OUTAGE["channels"]=0
        try:
            for _ in range(4):
                with self.assertRaises(urllib.error.HTTPError):
                    apps.open_with_retry(Down(),req,pause=0)
            self.assertEqual(len(calls),4+4+1+1)
            self.assertEqual(apps.open_with_retry(Up(),req),"ok")
            self.assertEqual(apps.YOUTUBE_OUTAGE["channels"],0,"one answer means it is back")
        finally:
            apps.YOUTUBE_OUTAGE["channels"]=0

    def test_random_youtube_503_does_not_open_the_week_long_circuit(self):
        import urllib.error
        from scripts.collect_app_updates import app_probe_retry_at
        def retry(host):
            exc=urllib.error.HTTPError("https://"+host+"/x",503,"Service Unavailable",{},None)
            return datetime.fromisoformat(app_probe_retry_at(exc,NOW,3))-NOW
        self.assertEqual(retry("www.youtube.com"),timedelta(hours=1))
        self.assertEqual(retry("example.com"),timedelta(days=7))
