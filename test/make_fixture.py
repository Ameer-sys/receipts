"""Builds a small fake Instagram export covering both JSON layouts, for tests. All data is invented."""
import json, sys, zipfile

T = 1768496400  # 2026-01-15 17:00 UTC, mid-month so no time zone moves it to another year
moji = lambda s: s.encode("utf-8").decode("latin-1")  # Instagram's odd text encoding
A = "your_instagram_activity/"
new_like = lambda i, u: {"timestamp": T + i * 86400, "media": [], "fbid": str(i), "label_values": [
    {"label": "URL", "value": f"https://www.instagram.com/p/N{i}/", "href": f"https://www.instagram.com/p/N{i}/"},
    {"label": "Caption", "value": moji("Easy recipe, ingredients below 🍜")},
    {"title": "Hashtags", "dict": [{"title": "", "dict": [{"label": "Name", "value": t}]} for t in ("fyp", "anime")]},
    {"title": "Owner", "dict": [{"title": "", "dict": [{"label": "URL", "value": "https://example.com/bio"}, {"label": "Name", "value": "Test"}, {"label": "Username", "value": u}]}]}]}
files = {
    A + "likes/liked_posts.json": [new_like(i, "test.alpha") for i in range(20)],
    A + "saved/saved_posts.json": {"saved_saved_media": [{"title": "test.beta", "string_map_data": {"Saved on": {"href": f"https://www.instagram.com/p/S{i}/", "timestamp": T + i * 3600}}} for i in range(5)]},
    # German labels: values must be found by shape
    A + "comments/post_comments_1.json": [{"media_list_data": [], "string_map_data": {"Kommentar": {"value": moji("so gut 🔥🔥")}, "Eigentümer": {"value": "test.gamma"}, "Zeit": {"timestamp": T + i * 7200}}} for i in range(3)],
    A + "story_interactions/story_likes.json": {"story_activities_story_likes": [{"title": "test.alpha", "string_list_data": [{"timestamp": T + 400}]}]},
    A + "media/posts_1.json": [{"media": [{"uri": "x.jpg", "creation_timestamp": T + 9000, "title": ""}]}],
    "connections/followers_and_following/followers_1.json": [{"title": "", "string_list_data": [{"href": "https://www.instagram.com/f1", "value": "f1", "timestamp": T - 9e6}]}],
    "connections/followers_and_following/following.json": {"relationships_following": [{"title": "f1", "string_list_data": [{"href": "https://www.instagram.com/_u/f1", "timestamp": T - 9e6}]}, {"title": "f2", "string_list_data": [{"href": "https://www.instagram.com/_u/f2", "timestamp": T + 5}]}]},
    A + "messages/inbox/friend_1/message_1.json": {"messages": [{"content": "must never be read", "timestamp_ms": 1}]},
}
with zipfile.ZipFile(sys.argv[1], "w", zipfile.ZIP_DEFLATED) as z:
    for name, data in files.items():
        z.writestr(name, json.dumps(data))
    z.writestr("media/posts/big.jpg", b"0" * 5_000_000, zipfile.ZIP_STORED)
