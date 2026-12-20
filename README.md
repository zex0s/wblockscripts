# wblockscripts

Userscripts for Tampermonkey. With Tampermonkey installed, click a script's install link and then Install.

## Real-Debrid Open in Infuse

Adds orange Infuse buttons that play the original file in Infuse:

- real-debrid.com: a small ▶ next to every download link (My Downloads and anywhere else the original file link appears).
- Debrid Media Manager library: a ▶ icon on every Real-Debrid row, beside DMM's own icons; it plays the biggest video file of that torrent.
- DMM file list (open a title): an Infuse button next to each file's DL button.
- DMM movie and show pages: an Infuse button after Watch on every result Real-Debrid can play, doing what Watch does with Infuse as the player. Click a result's folder to get the button on each file or episode.

On DMM it uses the Real-Debrid login DMM already keeps in your browser, through DMM's own servers as DMM does. Needs Infuse installed.

Install: [realdebrid-open-in-infuse.user.js](https://raw.githubusercontent.com/zex0s/wblockscripts/main/realdebrid-open-in-infuse.user.js)

## Real-Debrid Open in IINA

The same buttons in purple for IINA, in the same places (real-debrid.com, DMM library rows, file lists and movie and show pages), after the Infuse ones if you have that script too. Click it to play the original file in IINA. Needs IINA installed.

Install: [realdebrid-open-in-iina.user.js](https://raw.githubusercontent.com/zex0s/wblockscripts/main/realdebrid-open-in-iina.user.js)

## YouTube Preview Volume

Sets the volume of YouTube hover previews (home page, search, etc.). Default 15%; change it from the Tampermonkey menu on YouTube → **Set preview volume**.

Install: [youtube-preview-volume.user.js](https://raw.githubusercontent.com/zex0s/wblockscripts/main/youtube-preview-volume.user.js)

Port of [YouTube-Preview-Volume-Control](https://github.com/Master-Chief-Burner/YouTube-Preview-Volume-Control) by Master-Chief-Burner (MIT, see [LICENSE-YouTube-Preview-Volume-Control](LICENSE-YouTube-Preview-Volume-Control)).

## Hide X Username

Blurs your @username on x.com / twitter.com — in the account switcher (bottom-left) and on your profile page. Hover to reveal. Handy for screenshots and screen sharing. Your handle is detected automatically; mentions in tweets are left alone.

Install: [hide-x-username.user.js](https://raw.githubusercontent.com/zex0s/wblockscripts/main/hide-x-username.user.js)

## X Safari Back Fix

Fixes the X / Twitter feed going black in Safari after you open a tweet and go back, until you scroll. X restores your scroll position, but Safari keeps showing a stale one; the script does a quick jump to the top and back so Safari catches up.

Install: [x-safari-back-black-fix.user.js](https://raw.githubusercontent.com/zex0s/wblockscripts/main/x-safari-back-black-fix.user.js)

## X Scroll Refresh

Scroll up while at the top of your X home timeline to refresh it. Shift + scroll up jumps to the top. The notification is a pill in X's own style that follows its Light, Dim and Lights out themes, shown centred above the feed just below the For you / Following tabs so it covers no buttons. If you have the original Twitter Scroll Refresh installed, remove it.

Install: [x-scroll-refresh.user.js](https://raw.githubusercontent.com/zex0s/wblockscripts/main/x-scroll-refresh.user.js)

Modified from [Twitter Scroll Refresh](https://github.com/Xeron2000/twitter-scroll-refresh) by Xeron (MIT).

## X Hide New Posts Pill

Hides the floating pill with profile pictures and "posted" that X shows over the timeline when there are new posts. To show it again, turn on **New posts pill** at the top of the list in [X settings](https://x.com/settings/account).

Install: [x-hide-new-posts-pill.user.js](https://raw.githubusercontent.com/zex0s/wblockscripts/main/x-hide-new-posts-pill.user.js)

## Ghost Tweets

Shows tweets that are no longer on X, faded and tagged "Deleted", in their original place on a profile. They come from the [Wayback Machine](https://web.archive.org), so only tweets that were archived before they disappeared can be shown, with the counts, picture and a few replies saved at the time. It looks as far back as you have scrolled; to jump to a date, search X for something like `from:username since:2026-10-31 until:2026-11-02`.

Two switches at the top of the list in [X settings](https://x.com/settings/account), both on by default: **Search for deleted tweets automatically** and **Show deleted tweets automatically**. With either off, use the button under the profile name or above the search results.

While automatic searching is on, the username of each profile you open is sent to archive.org. "Deleted" means X no longer returns the tweet, which can have other causes.

Install: [ghost-tweets.user.js](https://raw.githubusercontent.com/zex0s/wblockscripts/main/ghost-tweets.user.js)

## ytpip

Adds a Picture-in-Picture button to the YouTube player controls (youtube.com and youtube-nocookie.com embeds). Click it to pop the video out; click again to bring it back.

Install: [ytpip.user.js](https://raw.githubusercontent.com/zex0s/wblockscripts/main/ytpip.user.js)

Based on [PiPifier](https://github.com/arnoappenzeller/PiPifier) (MIT).

## Twitch Auto PiP

Adds a switch next to Twitch's own Picture-in-Picture button that pops the stream out automatically. Each click cycles it: off, when you switch tabs, when you switch apps, or both. Coming back puts the stream back in the page (only if the script popped it out). The switch is drawn in Twitch's own toggle style and follows its light and dark themes.

Install: [twitch-auto-pip.user.js](https://raw.githubusercontent.com/zex0s/wblockscripts/main/twitch-auto-pip.user.js)

## YouTube Disable Number Keys

Stops the 0-9 keys (and numpad) from jumping the video to 0%-90% when pressed by accident. Typing numbers in search, comments etc. still works. To turn number-key seeking back on, use the **Number key seeking** toggle in the player's settings menu.

Install: [youtube-disable-number-keys.user.js](https://raw.githubusercontent.com/zex0s/wblockscripts/main/youtube-disable-number-keys.user.js)

## YouTube Hide Channel Watermark

Hides the channel watermark (the small branding button in the bottom right of the player). To show it again, turn on **Channel watermark** in the player's settings menu.

Install: [youtube-hide-watermark.user.js](https://raw.githubusercontent.com/zex0s/wblockscripts/main/youtube-hide-watermark.user.js)

## YouTube SponsorBlock

Skips sponsors and other segments using [SponsorBlock](https://sponsor.ajay.app) data. Segments are coloured on the progress bar (the part you've already watched stays clear), and a notice shows when one is skipped. Settings are in the player's settings menu → **SponsorBlock**: for each category, choose its colour and whether it shows on the bar, is skipped, and shows a notice. **Notification position** picks which corner of the player the notice appears in. **Seek bar** chooses whether segments are hidden, shown (cleared as you watch past them), or shown over the red played part too.

Install: [youtube-sponsorblock.user.js](https://raw.githubusercontent.com/zex0s/wblockscripts/main/youtube-sponsorblock.user.js)

Segment data from SponsorBlock (CC BY-NC-SA 4.0). Only a 4-character hash prefix of the video ID is sent, not the ID itself.

## YouTube Theater Plus

Enhances YouTube's theater mode: Fullpage Theater, an in-player title, Auto Open Theater, hiding the scrollbar and cards, closing theater with Esc, and showing the header when the mouse is near the top. Press **v** on YouTube to open its options. In theater mode the title shows once, in the bold in-player style, and YouTube's old **Scroll for details** button is back at the bottom of the player. Like the original, it turns into just the arrow after you have clicked it twice or seen it ten times. On Safari it also restores the missing arrow on YouTube's fullscreen **More videos** button.

Install: [youtube-theater-plus.user.js](https://raw.githubusercontent.com/zex0s/wblockscripts/main/youtube-theater-plus.user.js)

Based on [YouTube Theater Plus](https://greasyfork.org/en/scripts/480701-youtube-theater-plus) by Fznhq (GPLv3).
