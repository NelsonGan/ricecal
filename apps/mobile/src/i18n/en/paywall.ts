export const paywall = {
  /**
   * No prices live here. They used to, and it was wrong three ways: a Malaysian
   * user read dollars while being charged in ringgit, Apple and Play disagreed on
   * the lifetime figure, and every repricing needed an app release before the
   * paywall stopped lying. Prices come from `usePlanPrices` now, which reads the
   * store's own localised `priceString`.
   *
   * What is left is the words around the number and the slots it drops into.
   *
   * The line below is for offline, or a check that failed, which is not the same
   * as "you have not paid".
   */
  couldNotCheck: 'We could not check your subscription. Try again in a moment.',

  plans: {
    yearly: 'Yearly',
    /**
     * The yearly price over twelve months, which is the comparison somebody
     * makes against the monthly plan. The store hands back a formatted figure
     * and nothing else, so the unit is added here, or the card shows one
     * figure under another with no clue that they are different kinds of number.
     */
    perMonth: '{{price}} a month',
    /** The percentage is computed from the two live prices, never assumed. */
    yearlyBadge: 'SAVE {{percent}}%',
    yearlyBilling: 'Billed every year',
    monthly: 'Monthly',
    monthlyBilling: 'Billed every month',
    lifetime: 'Lifetime',
    lifetimeDetail: 'One payment, yours for good',
  },

  /**
   * The laurels between the plans and the comparison. The figures themselves
   * (4.8, 5K) are not copy; they live in `features/paywall/reviews.ts`.
   */
  proof: {
    /** Under "5K" in the second laurel. Kept short: it shares a laurel with the figure. */
    usersChoice: "Users' choice",
    /** What a screen reader says for a row of stars. */
    rated: 'Rated {{rating}} out of 5',
  },

  hard: {
    choosePlan: 'Choose your plan',
    assurance: 'No commitment, cancel any time',
    /**
     * The same reassurance for a plan with nothing to cancel. The shared line sat
     * over "One payment. No subscription, no renewal.", promising the reader they
     * could cancel a thing the sentence beneath said did not renew. What a
     * one-off purchase offers is the store's own refund window.
     */
    assuranceLifetime: 'One payment, refundable through the store',
    /**
     * One line per plan rather than one with the price and period interpolated.
     * Lifetime has no trial, so a free period before its one-off price would be
     * false about it. Each sentence lets a translator reorder the duration.
     */
    smallPrintYearly: 'Free for {{duration}}, then {{price}} a year.',
    smallPrintMonthly: 'Free for {{duration}}, then {{price}} a month.',
    smallPrintYearlyNoTrial: '{{price}} a year.',
    smallPrintMonthlyNoTrial: '{{price}} a month.',
    smallPrintLifetime: 'One payment of {{price}}. No subscription, no renewal.',
    trialDuration: {
      day_one: '{{count}} day',
      day_other: '{{count}} days',
      week_one: '{{count}} week',
      week_other: '{{count}} weeks',
      month_one: '{{count}} month',
      month_other: '{{count}} months',
      year_one: '{{count}} year',
      year_other: '{{count}} years',
    },
    /**
     * Shown until the store answers, so the sentence is never half a price. Not
     * "cancel any time": the assurance line above says that, and twice reads as a
     * promise made by somebody worried it was not believed.
     */
    start: 'Start free trial',
    startSubscription: 'Subscribe',
    startLifetime: 'Buy lifetime access',
    restore: 'Restore Purchase',
    /**
     * The two links guideline 3.1.2 requires beside a subscription price. Short,
     * because they sit side by side under the small print.
     */
    terms: 'Terms',
    privacy: 'Privacy',
    /** Two outcomes, and they used to share one sentence that assumed failure. */
    nothingToRestore: 'Nothing to restore on this account',
    notConfigured: 'Purchases are not set up in this build yet.',
    restored: 'Your purchase is back',
  },

  /**
   * What happens after "Start free trial", step by step, under the plans. Each
   * step names a day and a date, because "free for 7 days" in small print is
   * the line people miss and then dispute the charge over.
   *
   * The reminder is a promise the app keeps: `useTrialReminderSync` books it as
   * a notification once the trial has started. Do not reword it into something
   * the app does not do, such as an email.
   */
  timeline: {
    title: 'How your free trial works',
    today: 'Today',
    todayBody: 'Everything in Pro unlocks',
    remindBody_one: 'We remind you a day before it ends',
    remindBody_other: 'We remind you {{count}} days before it ends',
    chargeBody: 'You pay {{price}}. Cancel before then to pay nothing.',
  },

  /**
   * The notification the timeline promises. Written when it is booked, so it
   * fires in the language the app was in that day. No price: it is booked from
   * the store's receipt, which says when the trial ends and not what it costs.
   */
  trialReminder: {
    title_one: 'Your free trial ends tomorrow',
    title_other: 'Your free trial ends in {{count}} days',
    body: 'RiceCal Pro renews on {{date}}. Cancel before then to pay nothing.',
  },

  /**
   * Put once per trial on Today to somebody whose notifications are off, so
   * the reminder above can be sent. `openSettings` replaces `accept` once the
   * system prompt has been refused, since iOS will not show it again.
   */
  reminderOffer: {
    title: 'Want a reminder before you pay?',
    body_one:
      'Your free trial ends on {{date}}. Turn on notifications and we remind you a day before.',
    body_other:
      'Your free trial ends on {{date}}. Turn on notifications and we remind you {{count}} days before.',
    accept: 'Turn on notifications',
    openSettings: 'Open Settings',
    decline: 'Not now',
  },

  /**
   * The comparison table, written as two answers per line rather than one
   * sentence with a "but" in it. A cell has room for about three words, and the
   * discipline keeps it honest: "3 a day" against "Unlimited" is a fact a reader
   * can act on, where "limited scanning" against "unlimited scanning" is a sales
   * line repeated twice.
   *
   * The free column is mostly ticks, which is the point of having one: "you
   * already have a working diary, here is what it does not do yet" only reads as
   * generous if the ticks are real.
   *
   * No number on the Pro side of `snap`. The ceiling is a hundred a day, and printing
   * it would turn the row being sold into a restriction.
   */
  table: {
    sectionTitle: 'Everything in Pro',
    sectionSubtitle: 'See exactly what unlocks when you upgrade',
    title: 'FREE VS PRO',
    free: 'Free',
    pro: 'Pro',
    /**
     * The numbers are interpolated rather than written into the sentences. Each is
     * enforced in Postgres and mirrored in `@ricecal/shared`, and prose would be
     * the copy nobody thinks to change when the ceiling moves.
     *
     * Every row carries `free` and `pro`, empty on the ones drawn as a tick or a
     * dash: the bundle is typed and the table looks a value up by template
     * literal, so a missing half would not typecheck.
     */
    rows: {
      snap: {
        label: 'Snap a plate',
        // "3/day" rather than "3 a day": this is a VALUE in a narrow column
        // beside "Unlimited", not a sentence, and the slashed form is how a
        // rate is written when it has to sit in a table cell.
        free: '{{scans}}/day',
        pro: 'Unlimited',
      },
      describe: {
        label: 'Say what you ate, in words',
        free: '',
        pro: '',
      },
      barcode: {
        label: 'Scan a packet',
        free: '',
        pro: '',
      },
      search: {
        label: 'Search the food database',
        free: '',
        pro: '',
      },
      fix: {
        label: 'Fix a meal by describing it',
        free: '',
        pro: '',
      },
      recipes: {
        label: 'Save what you cook',
        free: '{{recipes}} recipes',
        pro: 'Unlimited',
      },
      routines: {
        label: 'Workout routines',
        free: '{{routines}} routines',
        pro: 'Unlimited',
      },
      groups: {
        label: 'Groups you start',
        free: '{{groups}} groups',
        pro: 'Unlimited',
      },
      recipeFill: {
        label: 'Fill a recipe in from a photo',
        free: '',
        pro: '',
      },
      videoImport: {
        label: 'Import recipes from videos',
        free: '{{imports}}/month',
        pro: 'Unlimited',
      },
      budget: {
        label: 'A calorie budget that fits you',
        free: '',
        pro: '',
      },
      health: {
        label: 'Apple Health and Health Connect',
        free: '',
        pro: '',
      },
      reminders: {
        label: 'Meal reminders',
        free: '',
        pro: '',
      },
      trends: {
        label: 'Trends',
        free: '7 days',
        pro: 'Up to a year',
      },
      reviews: {
        label: 'Weekly and monthly reviews',
        free: 'Latest week',
        pro: 'Every one',
      },
      photos: {
        label: 'Your meal photos',
        // "Kept 30 days" wrapped to two lines in a column sized for
        // "Unlimited"; the row's own label already supplies the verb.
        free: '{{days}} days',
        // "Unlimited" rather than "For good", which the two rows above use for
        // the same answer. A column is read for where it changes, and three ways
        // of writing "no ceiling" make a reader stop and compare them.
        pro: 'Unlimited',
      },
      widgets: {
        label: 'Home screen widgets',
        free: '{{widgets}} widgets',
        pro: 'All of them',
      },
    },
  },

  /**
   * The paywall at the end of onboarding. Distinct from `hard` because the moment
   * is: this is the first thing after the two permissions, addressed to somebody
   * who has not seen the app yet, and "Later" is a real option worded as one.
   *
   * No note under the buttons. It read "You can look around first. Logging a meal
   * needs Pro.", which was an apology for the button above it.
   */
  intro: {
    later: 'Maybe later',
  },

  /** What is left of the trial-ended screen: Subscription still offers this. */
  ended: {
    resume: 'Continue with Pro',
  },

  /**
   * What a refusal says.
   *
   * A refusal names what it refused. One line served every Pro-only button once,
   * on the grounds that the difference is writing rather than information. That
   * is true of the paywall, which is why there is still only one, and false of
   * the toast: the toast is the only thing that can say which button declined.
   *
   * Three of these are about the allowance rather than a feature. A free account
   * out of scans has somewhere to go, and the paywall opens behind the toast; a
   * Pro account at a hundred in one day is asked to get in touch; and an account
   * whose subscription lapsed mid-request is told which half failed.
   *
   * The free message names the number, because it counts plates rather than
   * requests to a model.
   */
  limit: {
    freeReached: 'That is your {{count}} scans for today. Pro scans as much as you like.',
    proReached: "You have hit today's scanning limit. Please contact admin.",
    /**
     * The lapsed case, as the second line under the feature sentence.
     */
    notEntitledDetail: 'Your subscription is not active.',
    /**
     * The store says this account has paid and our copy has not caught up, which
     * is the few seconds between a purchase settling and the webhook writing the
     * row. A separate sentence, because the alternative is showing a paywall to
     * somebody who has just bought it.
     */
    confirming: 'Your purchase is going through. Give it a moment and try again.',
    /**
     * One line per gated thing, keyed by the same `ProFeature` the funnel breaks
     * down by, so a sentence and its event cannot name different features.
     *
     * Written as the thing just attempted rather than the feature's name:
     * "Fixing a meal by describing it" rather than "Fix". One short sentence
     * each, since a toast is on screen for four seconds with the paywall arriving
     * underneath.
     *
     * `camera` is for the uncommon case: a fourth photographed plate is an
     * allowance and `freeReached` says so, where this is a camera scan refused
     * because the subscription lapsed.
     */
    feature: {
      camera: 'Scanning another plate today needs RiceCal Pro.',
      describe: 'Saying what you ate in words needs RiceCal Pro.',
      refine: 'Fixing a meal by describing it needs RiceCal Pro.',
      read_recipe: 'Filling a recipe in from a photo needs RiceCal Pro.',
      new_recipe: 'Keeping more than {{recipes}} recipes of your own needs RiceCal Pro.',
      video_import: 'Importing more than {{imports}} videos a month needs RiceCal Pro.',
      trend_range: 'Looking back further than a week needs RiceCal Pro.',
      new_routine: 'Keeping more than {{routines}} workout routines needs RiceCal Pro.',
      new_group: 'Starting more than {{groups}} groups needs RiceCal Pro.',
      workout_range: 'Workout progress past 3 months needs RiceCal Pro.',
      review: 'Reading an older review needs RiceCal Pro.',
      group_icon: 'More group icons need RiceCal Pro.',
      photo_retention: 'Keeping meal photos for good needs RiceCal Pro.',
      widgets: 'This widget needs RiceCal Pro.',
      avatar: 'More outfits need RiceCal Pro.',
      /**
       * The milestone offers, which no button refused, so each sentence marks
       * the milestone rather than a refusal. See `useProNudge`.
       */
      nudge_streak: '{{days}} days logged in a row. Nice work.',
      nudge_goal: 'You reached your goal weight. Nice work.',
    },
  },

  /**
   * The gate was tapped before the answer to "has this account paid" arrived.
   * Almost always a fraction of a second, and it used to be silent, which is
   * indistinguishable from a broken control. No paywall, because nobody has been
   * refused anything yet.
   */
  checking: 'Just a moment, we are checking your plan.',

  welcome: {
    // Was "You are in. Jom makan.", the one place the English copy switched
    // language to name who the app is for. The catalogue reaches across Asia and
    // beyond, so the welcome greets everybody in the language they are reading.
    title: "You are in. Let's eat.",
    /**
     * One short line, where each of these used to be two. "Everything is
     * unlocked, nothing to set up" is the same fact twice, and a receipt is read
     * in a second and left.
     *
     * Said only when the store actually started a trial. It was said to everybody
     * not buying lifetime, and an introductory offer is once per account per
     * subscription group, so anybody resubscribing was charged immediately and
     * told they had time free. `usePlanSummary` reads the period type off the
     * purchase rather than the button that was pressed, and the duration comes
     * from the selected store product.
     */
    body: 'Your free trial lasts {{duration}}. Everything is unlocked.',
    bodyTrialUnknown: 'Your free trial starts now. Everything is unlocked.',
    /** Paid straight away: a resubscriber, or an account with no offer left. */
    bodyActive: 'Everything is unlocked.',
    bodyLifetime: 'RiceCal Pro is yours for good. Everything is unlocked.',
    /**
     * Three or four words each, because they are captions under a glyph rather
     * than lines of a list. See `PERKS` in `app/paywall/welcome.tsx`.
     */
    perks: {
      log: 'Snap, scan or say it',
      database: 'Every dish and packet',
    },
    manageNote: 'Manage or cancel any time in Me, RiceCal Pro.',
    manageNoteLifetime: 'Paid once. There is nothing to renew or cancel.',
    // Not "Log my first meal", which it said while this button also raised the
    // log sheet: a purchase should hand somebody their app back rather than
    // pointing them at one feature of it.
    start: 'Go to my diary',
  },
} as const
