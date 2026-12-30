/**
 * News: the announcement card over Today and the list of them under Me.
 *
 * An announcement is pages, each a block named after its `key` in
 * `features/news/announcements.ts`, with a title and a body. The announcement
 * itself has a block too, holding only the title the list shows. A page's
 * button label is the destination's own name (`AnnouncementCard`), and a body
 * that names a screen uses that screen's title in the same language, so the
 * words match what the reader finds there.
 */
export const news = {
  /** The row under Me, and the list screen's title. */
  title: 'News',
  done: 'Got it',
  /** To the next page of a card. */
  next: 'Next',
  /** The dots under a card's pages, read by VoiceOver and TalkBack. */
  pageOf: 'Page {{page}} of {{count}}',
  widgetsNews: {
    /** Its row in the News list. Each page has its own title. */
    title: 'New widgets for your home screen',
  },
  widgetsHome: {
    title: 'New and better widgets',
    body: 'A bowl that empties as you eat, your streak, a month of dishes and more.',
    previewLabel: 'Three of the new widgets',
  },
  widgetsLooks: {
    title: 'Make each one yours',
    body: 'Pick its style, its colour and what it shows.',
    previewLabel: 'One widget in four styles',
  },
  widgetsFree: {
    /** The two widgets by the names they have in the widgets list. */
    title: 'Calories and Water are free',
    /** Said plainly: four of the others were free before this. */
    body: 'All other widgets are now part of RiceCal Pro.',
    previewLabel: 'The Calories and Water widgets',
  },
  update140: {
    /** Its row in the News list. Each page has its own title. */
    title: 'Your avatar, chat photos and more',
  },
  avatar: {
    title: 'Meet your avatar',
    /** Names the Personalisation screen, where its switch and Customise are. */
    body: 'It eats every meal you log on Today. Dress it up, or turn it off, in Personalisation.',
    previewLabel: 'Your avatar on Today',
  },
  chatPhotos: {
    title: 'Send photos in group chat',
    body: 'Share a photo with your group, or @mention a friend.',
    previewLabel: 'An example of photos shared in a group chat',
  },
  pastActivity: {
    title: 'Add a past activity',
    /** The button under it opens Add activity, so the body need not say where. */
    body: 'Missed a walk or a game? Add it with the calories it burned.',
    previewLabel: 'An example of an activity added by hand',
  },
  update130: {
    /** Its row in the News list. Each page has its own title. */
    title: 'Video recipes, one Social tab and more',
  },
  recipeImport: {
    title: 'Turn a cooking video into a recipe',
    /** Names three of the seven platforms, the three the picture shows. */
    body: 'Paste a link from TikTok, Instagram, Rednote and more, and we write the recipe.',
    /** The recipe in the picture. A dish, in the name it goes by here. */
    exampleName: 'Curry laksa',
    previewLabel: 'A cooking video becoming a recipe',
  },
  socialTab: {
    /** Social is the tab, named as the tab bar names it. */
    title: 'Friends and groups in one tab',
    body: "Your group's day now sits above the feed in Social.",
    /** A group in the picture, named as a group of friends would name it. */
    exampleGroup: 'Lunch crew',
    previewLabel: 'An example of the Social tab',
  },
  mealPlaces: {
    title: 'Remember where you ate',
    /** The button under it turns Locations on (`places:offerAccept`), so the body need not say how. */
    body: 'Tag meals with where you ate them, and see them all on a food map.',
    previewLabel: 'An example of a meal tagged with its place',
  },
  kitchenUnits: {
    title: 'Cups, spoons and more',
    body: 'Log food in teaspoons, tablespoons and cups, not only grams and portions.',
    previewLabel: 'An example of food measured in cups',
  },
  groupsNews: {
    /** Its row in the News list. */
    title: 'Groups: eat with friends',
  },
  groupsBoard: {
    /** "Groups" and "nudge" are the Groups tab's and the board's own words. */
    title: 'Eat together in Groups',
    body: 'See what friends eat each day, and nudge anyone who misses a meal.',
    previewLabel: "An example of a group's meals for the day",
  },
  groupsChat: {
    title: 'Chat with your group',
    body: 'Share meals and workouts, and react with an emoji.',
    previewLabel: 'An example of a meal shared in a group chat',
  },
  update110: {
    /** Its row in the News list. Each page has its own title. */
    title: 'Workouts, feed posts and a new camera',
  },
  workouts: {
    title: 'Log your workouts',
    body: 'Track sets, reps and rest in the new Workouts tab.',
    /** iOS only: the Apple Watch app is not on Android, so its body leaves it out. */
    bodyIos:
      'Track sets, reps and rest in the new Workouts tab, and your heart rate on Apple Watch.',
    previewLabel: 'An example of a workout being logged',
  },
  feedAutoShare: {
    title: 'Your meals now post to your feed',
    /** Workouts follow meals onto the feed, so the card says so. */
    body: 'Finished workouts post too. Turn either off in Edit profile.',
    /** The example post's author, who is the reader. */
    you: 'You',
    previewLabel: 'An example of a meal posted to your feed',
  },
  photoNote: {
    title: 'The camera is now full size',
    /** Names the Personalisation screen, where the switch is. */
    body: 'After a photo, it asks for a few details for a better estimate. Turn that off in Personalisation.',
    previewLabel: 'An example of the question after a meal photo',
  },
} as const
