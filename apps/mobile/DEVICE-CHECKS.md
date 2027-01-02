# Device checks

Run on each platform after a change to the app.

- [ ] The app boots to the Lessons tab.
- [ ] The Lessons, Decks, Assistant, Settings, and More tabs each open, and Settings → Sync opens and returns to Settings.
  Each tab shows desktop's icon for its place (Lessons the Dashboard's), so the unselected tabs are not blank;
  the selected tab's icon and label take the text color, the rest the muted one, in light and dark.
  On Android every tab shows its name, and the selected one has a filled box around its icon and name.
  More lists Presets and Templates; each opens its list, and back returns to More.
- [ ] In a lesson, a revealed card shows four grades, each with an interval.
- [ ] A fresh install opens on the Lessons tab, which says there are no decks yet and points to the Decks tab and sync:
  the starter content has none.
  That answer came back from `koloda` through an async UniFFI call.
- [ ] After joining a space, the Lessons tab shows the desktop library's decks with their due counts.
- [ ] Above the decks, the Lessons tab shows what was learned today against each daily limit, with ∞ for no limit.
  After a lesson, they count its cards.
- [ ] After force-quitting and reopening the app, the joined decks still show.
- [ ] A desktop card that uses every markdown kind, with a stored image, shows each kind in a lesson.
  A remote or embedded image shows its alt text instead.
- [ ] A card with code blocks fenced as `ts`, `python`, `bash`, and `html` shows their tokens in color in a lesson,
  in a light and a dark theme; the `html` block colors its `<script>` too.
  A block with no language shows plain.
  A reply with a fenced `ts` block in an assistant chat colors it the same way.
- [ ] A card with `H<sub>2</sub>O`, `x<sup>2</sup>`, `<u>word</u>`, and a paragraph of
  `<ruby>漢字<rt>かんじ</rt></ruby>` long enough to wrap shows the scripts lower and higher than the text, and each
  reading over its base.
  The bases sit on the baseline of the text beside them, and no line overlaps another, also with the system's largest
  text size.
- [ ] The card reads well with the system in light mode and in dark mode.
- [ ] In Settings → Interface, Dark with the system light turns every screen, the tab bar, the headers, the keyboard,
  and the leave dialog dark; Light with the system dark turns them light.
  The status bar's icons are dark on a light scheme and light on a dark one, in each of these cases.
  With System, switching the device's dark mode switches the app at once.
  After a force-quit, the app opens in the chosen scheme with no flash of the other.
- [ ] On a fresh install on a phone set to Russian, the app opens in Russian.
  In Settings → Interface, English switches the tabs, headers, Lessons tab, and lesson grades to English at once,
  and the choice holds after a force-quit.
- [ ] In Settings → Interface, Motion Off makes a graded card leave and the next appear at once, and a drag that grades
  nothing snaps back; On animates them even with the device's remove-animations setting on.
- [ ] Choosing a date or time format changes its preview and the last-sync time in Settings → Sync.
  An invalid custom date pattern shows an error on return and keeps the previous format.
- [ ] In Settings → Learning, lower New's limit and save; the Lessons tab's today's progress shows the new limit.
  A New limit above Total shows an error under the limits and saves nothing.
  With the screen scrolled to its top, that Save scrolls down until the error shows.
  Save is disabled until something changes.
  Back with an unsaved edit asks first: Keep Editing stays, and Discard Changes returns with nothing saved.
  Android asks in a sheet, where Back, a tap beside it, and a swipe down stay too.
  Day starts at shows AM and PM under a 12-hour time format and a 24-hour clock under a 24-hour one.
  The keyboard does not cover the field being edited.
  A change saved on desktop shows here while the field is untouched.
- [ ] In Settings → Learning, choose another default preset and template and save; "New deck" on the Decks tab starts
  on them, and desktop's new deck dialog does too after a sync.
- [ ] With each light and dark theme chosen and its scheme active, the Lessons tab, a lesson, and Settings read well,
  and the tab bar and headers match the screens.
  Switching the scheme keeps both theme choices.
- [ ] On Android, at the system's largest text size and in Russian, the tab names stay on one line inside their tabs,
  holding a tab shows its name large, and a choice whose words do not fit side by side is a select.
- [ ] On Android, a select with up to five choices opens in place without covering its value, and upward near the
  bottom of the screen; one with more opens a sheet.
  Back closes either without a change.
- [ ] On Android with TalkBack on, a question's sheet takes the focus, nothing behind it can be reached, and closing it
  returns to the button that opened it.
- [ ] Tapping the card's web link opens the system browser.
- [ ] The Lessons tab lists "All decks" first; each row's New, Learn, Review, and Total start a lesson of that type,
  and a zero does nothing.
  A Review lesson from "All decks" shows review cards from more than one deck.
- [ ] Starting a lesson opens the init screen with the default amounts and today's progress.
  Raising an amount past what is available holds it there, Total follows, and Start is disabled at a Total of zero.
  The keyboard covers neither the amounts nor Start.
- [ ] While studying, Done and Left count the graded and remaining cards, and the bar fills as cards are graded.
- [ ] Tap a deck's Total, then Start; study ten cards with swipes and buttons.
  Left is Again, down is Hard, right is Good, up is Easy.
  A short card that fits the screen grades all four once revealed, up included.
  Each grade button shows its arrow, and a drag shows the grade it would give on the card.
- [ ] Mid-lesson, the back button, the back gesture, and the header's back control each ask before ending it.
  The dialog, a sheet on Android, shows only "Continue studying" and "End session", with no empty space above them.
  "Continue studying" keeps the card as it was, and "End session" returns to the Lessons tab.
  On the init screen and the done screen, back leaves at once.
- [ ] Reveal a card too long for the screen; scrolling it up and down grades nothing.
  At its top a swipe down grades Hard, and at its bottom a swipe up grades Easy, also when the swipe is slow.
  Swipes, card transitions, and haptics feel native.
- [ ] On a new card, "Good" shows the same interval as on desktop.
- [ ] On a card whose template types an answer, the keyboard opens on the input and covers neither it nor
  "Continue".
  A tap on the card beside the input closes the keyboard and does not reveal the answer.
  The return key submits; a right answer in another case shows as correct, and a wrong one shows the correct value.
- [ ] After force-quitting and reopening the app, the deck's due count has dropped.
- [ ] The Decks tab lists the decks oldest first; tapping one opens its cards, titled with the deck.
  A deck's title on the Lessons tab opens nothing.
  On a fresh install, the Decks tab says there are no decks yet; pulling it down shows a deck added on desktop.
- [ ] On a fresh install, "New deck" on the Decks tab opens a form whose preset and template are the starter ones.
  Add a deck: its cards open, and back returns to the Decks tab, which lists it; after a sync, desktop has it.
  Adding with a blank title shows an error under it and adds nothing.
  The keyboard covers neither the title nor "Add deck".
- [ ] On a deck's cards, Details opens its title, notes, preset, and template.
  Change all four and save: the cards screen shows the new title, and desktop shows the changes after a sync.
  A blank title shows an error under it and saves nothing.
  Save is disabled until something changes.
  Back with an unsaved edit asks first: Keep Editing stays, and Discard Changes returns with the deck unchanged.
  With the form untouched, a rename made on desktop shows in it once the phone syncs.
  The keyboard does not cover the notes.
- [ ] On a deck's Details, Delete deck asks first and counts the deck's cards; a deck with none asks only about the
  deck.
  Cancel keeps the deck; Delete returns to the Decks tab without it, and the Lessons tab no longer lists it.
  After an unsaved edit, Delete returns without asking about the edit.
  Desktop loses the deck, its cards, and their reviews after it syncs.
  Each card shows its first two fields, a markdown field without its marks, an image as 🖼️, audio as 🔊, and video
  as 🎬, and its state;
  a graded card shows its due time.
  A deck with no cards says so, and pulling the list down shows a card added on desktop.
- [ ] In a deck's cards, searching for a markdown card's words finds it in any case, and its marks find nothing.
  The keyboard covers neither the search nor the first card.
- [ ] In a deck's cards, "Filter and sort" opens a screen of sorts, states, and due status.
  Choosing Review and Learning shows only those cards once back, and the button reads "Filter and sort (2)".
  With a search too, a card must match both.
  "Overdue" shows the cards due by now, and "Not yet due" the rest, new cards among them.
  A deck whose cards use two templates also offers each template; a deck with one does not.
  Reset clears them all; leaving the deck and opening it again starts with no filters.
- [ ] On "Filter and sort", sorting by the first field lists the deck's cards alphabetically, in any case, and
  Descending reverses them; sorting by Due puts new cards first, and Default order restores the added order.
  The sort lasts after going back to the cards and back again, and the button counts it.
- [ ] Tapping a card opens its view: each field under its title, a markdown field rendered with its image,
  the state, and the creation time.
  A graded card also shows its due time, stability, difficulty, lapses, and its reviews oldest first.
  Delete the card on desktop while its view is open; after the phone syncs, the view says the card no longer exists.
- [ ] On a card's view, Preview shows the card as a lesson would: its front, then the rest after Continue or a tap.
  On a template that types an answer, the keyboard opens on the input, return checks it, and a wrong answer shows the
  right one; no grades show, and back returns to the card's view with the card unchanged and no review added.
- [ ] On a template with an optional reveal field and an optional text field set to type, a card with both empty
  shows no gap where the reveal field would be, in a lesson and in Preview.
  The type field still asks for an answer; return with nothing typed reveals the card and shows no correct value.
- [ ] On a card's view, Edit opens its fields; change one and Save: the view shows the change, and desktop does after
  it syncs.
  Clearing a required field and saving shows an error under it; back discards the draft.
  The keyboard covers neither the field being edited nor Save.
  With the form untouched, an edit made on desktop shows in it once the phone syncs.
- [ ] In a deck's cards, "Add a card" opens the deck template's fields; fill them and add: the form clears and counts
  the card, and back shows it in the list and, after a sync, on desktop.
  Adding with a required field empty shows an error under it and keeps the draft.
- [ ] On a deck whose template has a cloze field, add `{{c1::Paris::city}} is the capital of {{c2::France}}`: the list
  shows two cards, whose layout names end in c1 and c2.
  Preview of the first shows "[city]", then Paris in its place, both in the link color; that of the second shows
  "[...]", then France.
  Edit the text to add `{{c3::Europe}}` and to leave Paris without its deletion: a third card appears, and the first
  stays and hides nothing.
  A text with no deletion shows an error that asks for one and adds nothing.
- [ ] In a markdown cloze field, `ich **{{c1::geh}}**e` shows no asterisk, before and after the reveal.
- [ ] A card with an inline `\(a_1 + \sqrt{2}\)`, a `$$…$$` formula wider than the card, a matrix, and
  `\(\ce{2H2 + O2 -> 2H2O}\)` draws each in the color of the text, in a lesson, in the card view, and in an assistant
  reply; the broken `\(\frac{a\)` shows as written.
  An inline formula wider than the card moves to a line of its own.
- [ ] On a revealed card, dragging a formula wider than the card sideways, slowly, quickly, and past its end, scrolls it
  and grades nothing.
  A sideways swipe that starts beside it, or on a formula that fits, grades, and a swipe up or down that starts on it
  still works.
- [ ] In a markdown cloze field, `\(\ce{H2{{c1::SO4}} + {{c2::2}}H2O}\)` shows "[...]" in the formula, then the deletion
  in the link color, with the same chemistry on both cards.
- [ ] In "Add a card", type half a card, go to the home screen, and end the process with
  `adb shell am kill com.koloda.app`; open the app and "Add a card" for the same deck: the text is there.
  Back and "Add a card" again: the form is empty.
- [ ] On a graded card's view, "Reset progress" asks first; Cancel keeps its progress, and "Reset progress" makes it
  New, without its reviews; an untouched card has no reset.
  Delete asks first; Cancel keeps the card, and "Delete card" returns to the list without it.
  Desktop loses the card after it syncs.
- [ ] On a graded card's view, "Set due date" with `0` makes the card due at once, and with `7` due in seven days; the
  reviews list "Due date set" with the date, and desktop shows both after a sync.
  An untouched card has no "Set due date".
- [ ] With a New card and two graded ones selected, "Set due date" counts 2; `10-3` cannot be applied, and `3-10` gives
  the two due dates in that range and ends the selection.
- [ ] On a card's view, "Suspend" marks the card as suspended and "Unsuspend" clears the mark; the list shows the mark
  with the whole due time of a graded card, and "Filter and sort" shows only the suspended cards, or only the others.
  With a suspended card and another selected, the button reads "Suspend", and "Unsuspend" once both are suspended.
- [ ] In a deck's cards, a long press selects a card and shows the count with Reset progress, Delete, Cancel,
  "Set due date", and "Suspend"; taps then select and clear cards.
  Back, the back gesture, and the header's back control end the selection and stay on the deck.
  With two selected, a search that hides one counts 1, and Delete asks, then deletes only the shown one.
  With only New cards selected, Reset progress is disabled.
  With a New card and two graded ones selected, Reset progress asks with a count of 2, then makes both New and ends
  the selection; desktop shows them New after a sync.
- [ ] More → Presets lists the presets oldest first; tapping one opens its editor, titled with the preset.
  Change the title, the notes, retention, fuzz, the weights, a learning step's amount and unit, and the maximum
  interval, and save: desktop shows the changes after a sync, and a lesson on a deck that uses it grades with them.
  "Add a learning step" copies the last step, and on an empty list adds the default first step; a step's remove
  removes it.
  Weights that are not 34 numbers show an error under them and save nothing.
  Back with an unsaved edit asks first: Keep Editing stays, and Discard Changes returns with nothing saved.
  With the form untouched, a rename made on desktop shows in it once the phone syncs.
  The keyboard does not cover the field being edited.
- [ ] On a preset whose decks have reviews on several days, Optimize weights is disabled while the editor has an
  unsaved change, and once saved opens the optimization screen, which starts at once and shows its progress.
  Note how long a run takes and whether the app stays responsive while it trains.
  Cancel during a run returns to the editor; so does back, and starting again runs from the start.
  A finished run shows the reviews used and the two scores; Apply returns to the editor with the new weights, and
  desktop has them after a sync. Discard returns with the weights unchanged.
  On a fresh preset no deck uses, the screen says there are not enough reviews.
- [ ] A finished run with new weights shows "Reschedule due dates", on.
  Apply with it on moves the due dates of the preset's review cards; the Lessons tab counts the cards now due.
  Apply with it off leaves every due date as it was. The option is on again the next time the screen opens.
- [ ] In a preset's editor, a change to retention, the maximum interval, or the weights shows "Reschedule due dates",
  on; a change to any other parameter does not. Saving with it on moves the review cards' due dates, and desktop has them after a
  sync; with it off they stay. After the save the option is gone until the next such change.
- [ ] "New preset" on More → Presets opens a title form; adding opens the new preset's editor with the default
  parameters, and back returns to More → Presets, which lists it; desktop has it after a sync.
  Clone on a preset with notes opens a title form; cloning opens the clone's editor with the source's parameters and
  no notes, and back returns to the source. Clone is disabled while the title is blank.
- [ ] On a preset's editor, Delete preset is disabled and says why on the default preset and on the only one left.
  On a clone no deck uses, it asks first; Delete returns to More → Presets without it.
  On a clone two decks use, the editor counts them and offers the other presets, starting on the first; choose
  another and delete: both decks use the chosen preset, on the phone and on desktop after a sync.
  Cancel keeps the preset and its decks.
- [ ] More → Templates lists the templates oldest first; tapping one opens its editor, titled with the template.
  Change the title, the notes, a field's title, type, and required flag, and a layout operation, and save:
  the header shows the new title, and desktop shows the changes after a sync.
  "Add a field" adds a field and a Display layout row; removing a field removes its layout row too.
  A blank title shows an error under it and saves nothing.
  Back with an unsaved edit asks first: Keep Editing stays, and Discard Changes returns with nothing saved.
  On a template cards use, type and required are disabled and adding and removing fields are hidden.
  With the form untouched, a rename made on desktop shows in it once the phone syncs.
  The keyboard does not cover the field being edited.
- [ ] On a new template's editor, set one field of a layout to Cloze and save, then a second one: an error says that a
  layout can have only one cloze field.
  On a template cards use, setting a layout's field to Cloze and saving says why it is refused and saves nothing.
- [ ] "New template" on More → Templates opens a title form; adding opens the new template's editor, with Front and
  Back fields named in the app's language, and back returns to More → Templates, which lists it.
  Add is disabled while the title is blank; desktop has the new template after a sync.
- [ ] Clone on a template cards use opens a title form; cloning opens the clone's editor, unlocked, with the source's
  fields and layout and no notes, and back returns to the source.
- [ ] On a template's editor, Delete template is disabled and says why on a template cards use, on the default
  template, and on one a deck uses.
  On a clone no deck uses, it asks first; Cancel keeps it, and Delete returns to More → Templates without it.
  Desktop loses the template after it syncs.
- [ ] On a template's editor, press and hold a field's handle, then drag it below the next field: the other fields make
  room, and the field stays where it is dropped; the layout keeps its order. A layout row drags the same way.
  Right after the editor opens, the first field drags as well as the others.
  A quick drag on a handle scrolls the screen and lifts nothing, and the screen does not scroll while a row is lifted.
  Both work on a template cards use. With TalkBack, a handle's actions move its row up and down.
  With Motion Off, the rows making room jump instead of sliding. Save keeps both orders, and desktop shows them after
  a sync.
- [ ] Settings → AI on a fresh install says there are no profiles.
  "Add a profile" with OpenRouter and a key adds it; the list shows it with its provider, and it is still there after
  a force-quit.
  Adding with no key shows an error under the key and keeps the title.
  An OpenAI-compatible address `http://example.com/v1` shows an error under the base URL and is not added;
  `http://192.168.1.10:8000/v1` is added.
  On a release build, a chat with a profile on `http://` at a local network address gets replies.
- [ ] On an iPhone with an AI profile, and in a space, delete the app and install it again: it opens with no profiles
  and in no space; adding a profile and joining the space work, and both are still there after a force-quit.
- [ ] Opening a profile shows its key only as "Replace the stored key"; a title-only save keeps the key working, and
  Replace with a new key saves it.
  Delete asks first; Cancel keeps the profile, and Delete returns to the list without it.
  Back from a new profile, a profile, or its Models with an unsaved edit asks first: Keep Editing stays, and Discard
  Changes returns with nothing saved.
- [ ] On a profile, Models lists the provider's models; with All, the checkboxes are disabled.
  Choosing Selected, checking two models, and saving keeps only those; reopening shows them checked.
  With the network off, the list says it could not load and Try again loads it once the network is back.
- [ ] On an OpenAI-compatible profile, Models shows "Accepts images" and "Accepts PDF" off under each model; on an
  OpenRouter profile, under none.
  Turning on "Accepts images" for a model and saving lets an assistant chat on it attach an image; reopening Models
  shows the switch on.
- [ ] The first run of the AI packages under Hermes: add a profile for a provider with a key, and for Ollama or
  LM Studio on the network; each one's Models lists its models.
- [ ] The Assistant tab on a fresh install says there are no conversations; "New conversation" with no profile
  says so, and "Open AI settings" opens Settings → AI.
- [ ] With a profile, send a prompt: the reply streams in as rendered markdown, the input clears, and the keyboard
  covers neither the input nor the last message.
  Back lists the conversation by its prompt, newest first.
- [ ] Stop during a reply keeps its text and says Canceled; Retry streams it again.
- [ ] Each prompt shows "Today at" and its time; a prompt sent before today shows its date and time.
  Copy under a prompt copies its text.
  Copy under a finished reply copies its text, with proposed cards first and a link as its text; a reply that is
  still streaming offers no Copy.
- [ ] Revert under an earlier prompt hides it and every later turn, puts its text in the input, and shows Restore.
  Restore brings them back with the text typed before.
  Revert again and send the edited prompt: the hidden turns are gone and the new reply streams.
  Revert during a reply stops it.
- [ ] With the network off, a prompt fails with its error and Failed; Dismiss hides the error, and Retry with the
  network back streams the reply.
- [ ] Send the app to the background during a reply; on return the reply says Interrupted with its text so far,
  and a new prompt streams.
  Force-quit and reopen: the conversation opens with its messages.
- [ ] The model row above the input shows the profile and model; it opens the picker.
  Choosing another profile picks its first allowed model; a profile with an allowlist offers only those models.
  A model with reasoning levels offers them, and the next reply uses the chosen level; a model without them offers
  none.
  Back in the chat, the row shows the choice; "New conversation" starts on it, also after a force-quit.
- [ ] Each conversation in the list shows its age, such as 5m or 2h.
  Send a long prompt and go back to the list: the row shows a running dot, which turns into an unread dot when the
  reply ends; opening the conversation clears it, also after a force-quit.
- [ ] A conversation saved by a newer app shows why it can't be opened.
  Reset conversation asks first, then opens it empty; Delete in the header removes it.
- [ ] Clone in a conversation's header is disabled during its first reply.
  Afterwards it opens a copy with the same turns and an empty input; Back returns to the list, which shows both.
- [ ] Delete in a conversation's header asks first; Cancel keeps it, and Delete returns to the list without it.
  A new conversation with no prompt sent is deleted without asking.
- [ ] The first tool call under Hermes: ask "Which decks do I have?"; a "List decks" row shows the deck count above
  the answer, which names the decks.
  Pressing the row shows the tool, its input, and its output; pressing it again folds it.
- [ ] Ask the assistant to create a deck: a "Create deck" row shows its title, and the Decks tab lists it at once.
- [ ] Ask "Does sync work?": the answer says this is the mobile app and gives the state Settings → Sync shows.
- [ ] With a model that reasons, a Thinking row shows while it thinks and reads Thought after; pressing it shows the
  reasoning.
- [ ] Stop a reply while a tool row is running: the row says Canceled.
- [ ] Ask for three cards in a deck: the reply lists them with their fields, all checked, and Add stays disabled
  until the reply ends.
  Unchecking one makes Select all partly checked; Add then marks the others Added, and the deck's cards list them.
- [ ] Delete that deck and reopen the conversation: its cards show without checkboxes, and a notice says the deck is
  gone.
- [ ] Settings → AI → Assistant shows the built-in prompt under Default, selectable but not editable.
  Custom starts from that prompt; edit it, set the temperature to 0.7, and Save: the next reply follows the prompt,
  and both hold after a force-quit.
  Default again keeps the custom text for the next switch; a temperature of 2.5 says it must be between 0 and 2.
  Back with an unsaved edit asks first: Keep Editing stays, and Discard Changes returns with nothing saved.
- [ ] Ask the assistant to switch to dark mode: the app turns dark at once, and the "Change settings" row offers Undo.
  Undo turns it light again and the row says Undone, also after a force-quit.
- [ ] Ask it to start the day at five: Settings → Learning shows the new day start without a reload.
- [ ] Ask for a link to the learning settings: tapping it opens Settings → Learning over the chat, and Back returns
  to the conversation.
  A link to one deck opens its cards; after that deck is deleted, the same link says the deck no longer exists.
- [ ] Ask the assistant to link to the hotkey settings: the link shows as plain text.
- [ ] Ask "Where do I change the daily limits?": the answer names Settings → Learning on the phone, not a desktop
  screen, and links to it.
  Ask where presets are: the answer names More → Presets.
- [ ] With a model that accepts images and PDF, Attach in an assistant chat opens the system file picker; picking an
  image, a PDF, and a `.md` file shows the image's thumbnail and the two files' names above the prompt.
  Sending with or without text shows them on the message, and the reply reads all three.
- [ ] Attach a file larger than its cap, a `.docx`, and an image with a model that does not accept images; each says
  why, and the others still attach.
  Remove takes a file off the prompt.
- [ ] Revert a prompt that had files; they are back above the prompt.
  Switch to a model that does not accept images in a conversation that has one; Send is disabled and says why.
- [ ] Force-quit and reopen with files attached to an unsent prompt; they are still there.
- [ ] In an assistant chat, typing `@` lists the decks, templates, and presets by title, each naming its kind;
  typing after it filters the list, and `me@` opens none.
  Tapping a deck shows `@` and its title in the link color, and the caret sits after it and a space.
- [ ] Backspace at the end of a mention removes it whole; tapping inside it and typing removes it too.
  Typing right before or after it leaves it.
- [ ] Send a prompt with a mention: the message shows it in the link color, the reply knows the deck, and Copy
  copies `@` and its title; Revert puts the mention back in the prompt, and typing after it still works.
- [ ] Record in `docs/decisions/MOBILE-HOST.md` (§Why): the cold start to the Lessons tab in a release build, and a feel
  verdict for the phone.
- [ ] On Android, record in `docs/decisions/MOBILE-HOST.md` (§Why): the swipe frame rate in the performance monitor.
- [ ] After a fresh install, Settings → Sync shows the engine's status (not in a space), not an error.
- [ ] On a fresh install: on desktop, issue a pairing code; on the phone, enter the server address and the code,
  check the preview, and join.
  The desktop library arrives, and a card with an image shows that image in a lesson.
- [ ] Grade a card on the phone; desktop shows its new due time after it syncs.
- [ ] Grade a card on desktop; after the phone returns to the foreground, it shows the change.
- [ ] With the server stopped, the Settings tab shows a dot and Settings' Sync row says sync needs attention;
  once the server is back and sync recovers, the dot goes and the row says up to date.
  On a fresh install, neither shows.
- [ ] Grade a card on desktop, then press "Sync now" in Settings → Sync; the status shows syncing, then up to date,
  and the phone shows the change.
- [ ] Set the space's quota below its size (`koloda-server quota`), then change a card on the phone: the Settings tab
  shows a dot, and Settings → Sync says the space is full.
- [ ] Force-quit and reopen the phone app; it is still in the space, and the status is in sync.
- [ ] Enter a wrong code; the screen says the code is wrong.
- [ ] In Settings → Sync, "Invite a device" shows a code and the server address with a countdown.
  Each copy button puts its value on the clipboard; desktop joins with the pasted code.
  After ten minutes the code says it expired, and "New code" issues another.
  With the server stopped, it says why and offers "New code".
- [ ] Settings → Sync lists the space's devices with their systems and last-seen times, and marks this phone.
  Removing the desktop asks first, offers a device it invited, unchecked, and the desktop then stops syncing.
  With the server stopped, the list says why and "Try again" loads it once the server is back.
- [ ] "Leave the space" asks first; once left, the phone shows the join form, and desktop no longer lists it.
  With the server stopped, leaving says why and the phone stays in the space.
- [ ] Remove the phone from desktop; on its next sync, the phone says it was removed and shows the join form.
- [ ] Leave the space, then join it again with a new code: the phone re-attaches with its data and no choice.
- [ ] Leave the space, join another one: the phone asks to add or replace its data, and leaving is offered too.
  A force-quit before choosing asks again on reopen.
  Replace asks once more, then the phone shows only the new space's decks; Add keeps both libraries on every device.
  With the server stopped, a choice says why and deletes nothing.
- [ ] Restore the server from a backup that replaces every device's data; the phone says so and offers "Continue".
  Continuing asks once more, then the phone holds the backup's data.
- [ ] Change a card on desktop, then send the phone app to the background and force a background run
  (`adb shell cmd jobscheduler run -f com.koloda.app <job id>`, the id from `adb shell dumpsys jobscheduler`).
  Desktop's change is on the phone when the app opens, before any foreground sync; it also arrives after a
  force-quit.
- [ ] Join a space and send the app to the background while the space downloads; a forced background run downloads
  nothing, and the download goes on once the app opens.
- [ ] Settings → Sync shows "Download images" with Always selected.
  An image added to a card on desktop downloads as soon as the card arrives.
- [ ] Choose "Not on mobile data", then turn Wi-Fi off so the phone is on mobile data (on the emulator, or mark the
  Wi-Fi network metered: `adb shell cmd netpolicy set metered-network <ssid> true`).
  A card with a new image arrives, the image shows its alt text, and the status counts it among the files that wait
  without saying sync needs attention.
  Once the phone is on Wi-Fi again, the image downloads and replaces the alt text.
  The choice is still selected after a force-quit.
- [ ] With "Not on mobile data" on mobile data, a forced background run brings desktop's card changes but no image.
- [ ] Choose "When shown"; a card with a new image arrives without its image.
  Opening the card, in its view or a lesson, shows the alt text, then the image once it downloads.
  Images still upload from the phone under each choice.
- [ ] Settings → Sync shows "Download audio and video" below "Download images", with Not on mobile data selected.
  On mobile data, a card with a new video and a new image arrives; the image downloads, and the video waits and
  counts among the downloads that wait.
  Once the phone is on Wi-Fi again, the video downloads.
  Choosing Always for it leaves "Download images" as it was, and both choices are still selected after a
  force-quit.
- [ ] A desktop card with an MP3, an M4A, an AAC, an Ogg, a WAV, a FLAC, and a sound-only WebM file shows a play
  button for each in its view, its preview, and a lesson, with the alt text and 0:00 out of the file's length;
  nothing plays on opening it.
  Play sounds the file and counts up; Pause stops it; once it ends, Play starts it over.
  Leaving the card stops the sound.
- [ ] A desktop card with an MP4, a WebM, and a MOV video shows each as wide as the card and shaped like the video,
  with the phone's own controls; nothing plays on opening it.
  Each plays with sound, seeks, and goes full screen and back.
  A video whose codec the phone cannot decode shows its alt text.
- [ ] Under "When shown" for audio and video, opening a card with a new audio file shows its alt text, then its
  play button once it downloads.
- [ ] Installing this build asks for no new permission, and Android's app info lists no microphone permission.
