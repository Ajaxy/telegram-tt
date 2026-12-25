import { Api as GramJs } from '../../../lib/gramjs';

import type {
  ApiAppConfig, ApiLimitType, ApiPremiumSection, ApiStoryFeatureAvailability,
} from '../../types';

import { omitUndefined } from '../../../util/iteratees';
import {
  DEFAULT_APP_CONFIG,
  DEFAULT_LIMITS,
} from '../../../limits';
import localDb from '../localDb';
import { buildJson } from './misc';

type LimitType = 'default' | 'premium';
type Limit =
  | 'upload_max_fileparts'
  | 'stickers_faved_limit'
  | 'saved_gifs_limit'
  | 'dialog_filters_chats_limit'
  | 'dialog_filters_limit'
  | 'dialogs_folder_pinned_limit'
  | 'dialogs_pinned_limit'
  | 'message_length_limit'
  | 'caption_length_limit'
  | 'channels_limit'
  | 'channels_public_limit'
  | 'about_length_limit'
  | 'chatlist_invites_limit'
  | 'chatlist_joined_limit'
  | 'recommended_channels_limit'
  | 'saved_dialogs_pinned_limit'
  | 'reactions_user_max'
  | 'aicompose_tone_saved_limit'
  | 'bots_create_limit'
  | 'story_caption_length_limit'
  | 'story_expiring_limit'
  | 'stories_sent_weekly_limit'
  | 'stories_sent_monthly_limit'
  | 'stories_suggested_reactions_limit';
type LimitKey = `${Limit}_${LimitType}`;
type LimitsConfig = Record<LimitKey, number>;

export interface GramJsAppConfig extends LimitsConfig {
  emojies_sounds: Record<string, {
    id: string;
    access_hash: string;
    file_reference_base64: string;
  }>;
  emojies_send_dice: string[];
  emojies_send_dice_success: Record<string, {
    value: number;
    frame_start: number;
  }>;
  groupcall_video_participants_max: number;
  reactions_uniq_max: number;
  chat_read_mark_size_threshold: number;
  chat_read_mark_expire_period: number;
  pm_read_date_expire_period: number;
  reactions_user_max_default: number;
  reactions_user_max_premium: number;
  autologin_domains: string[];
  autologin_token: string;
  url_auth_domains: string[];
  web_app_allowed_protocols?: string[];
  web_widgets_disabled?: boolean;
  whitelisted_domains: string[];
  premium_purchase_blocked: boolean;
  giveaway_gifts_purchase_available: boolean;
  giveaway_add_peers_max: number;
  premium_bot_username: string;
  premium_invoice_slug: string;
  premium_promo_order: string[];
  default_emoji_statuses_stickerset_id: string;
  hidden_members_group_size_min: number;
  autoarchive_setting_available: boolean;
  authorization_autoconfirm_period: number;
  giveaway_boosts_per_premium: number;
  giveaway_countries_max: number;
  boosts_per_sent_gift: number;
  stars_paid_reaction_amount_max: number;
  // Forums
  topics_pinned_limit: number;
  // Stories
  story_viewers_expire_period: number;
  stories_changelog_user_id: number;
  stories_pinned_to_top_count_max: number;
  stories_posting?: ApiStoryFeatureAvailability;
  stories_entities?: ApiStoryFeatureAvailability;
  stories_area_url_max?: number;
  weather_search_username?: string;
  // Boosts
  group_transcribe_level_min?: number;
  channel_bg_icon_level_min?: number;
  channel_profile_bg_icon_level_min?: number;
  channel_emoji_status_level_min?: number;
  channel_wallpaper_level_min?: number;
  channel_custom_wallpaper_level_min?: number;
  group_profile_bg_icon_level_min?: number;
  group_emoji_status_level_min?: number;
  group_wallpaper_level_min?: number;
  group_custom_wallpaper_level_min?: number;
  group_emoji_stickers_level_min?: number;
  speech_to_text?: string;
  new_noncontact_peers_require_premium_without_ownpremium?: boolean;
  channel_restrict_sponsored_level_min?: number;
  channel_revenue_withdrawal_enabled?: boolean;
  // Upload premium notifications
  upload_premium_speedup_notify_period?: number;
  upload_premium_speedup_download?: number;
  upload_premium_speedup_upload?: number;
  stars_gifts_enabled?: boolean;
  stargifts_message_length_max?: number;
  stargifts_convert_period_max?: number;
  starref_start_param_prefixes?: string[];
  ton_blockchain_explorer_url?: string;
  stars_paid_messages_available?: boolean;
  stars_usd_withdraw_rate_x1000?: number;
  stars_usd_sell_rate_x1000?: number;
  stars_paid_message_commission_permille?: number;
  stars_paid_message_amount_max?: number;
  stargifts_pinned_to_top_limit?: number;
  freeze_since_date?: number;
  freeze_until_date?: number;
  freeze_appeal_url?: string;
  channel_autotranslation_level_min?: number;
  stars_stargift_resale_amount_max?: number;
  stars_stargift_resale_amount_min?: number;
  stars_stargift_resale_commission_permille?: number;
  stargifts_craft_attribute_permilles?: number[];
  ton_stargift_resale_amount_min?: number;
  ton_stargift_resale_amount_max?: number;
  ton_stargift_resale_commission_permille?: number;
  stargifts_fixed_sale_enabled?: boolean;
  stargifts_fragment_resale_enabled?: boolean;
  onchain_stargift_offers_enabled?: boolean;
  stargifts_ton_resale?: ApiAppConfig['starGiftTonResale'];
  stargifts_stars_resale?: ApiAppConfig['starGiftStarsResale'];
  stargifts_merged_resale_collections_limit?: number;
  stars_suggested_post_amount_max?: number;
  stars_suggested_post_amount_min?: number;
  stars_suggested_post_commission_permille?: number;
  stars_suggested_post_age_min?: number;
  stars_suggested_post_future_max?: number;
  stars_suggested_post_future_min?: number;
  no_forwards_request_expire_period?: number;
  ton_suggested_post_commission_permille?: number;
  ton_suggested_post_amount_max?: number;
  ton_suggested_post_amount_min?: number;
  ton_usd_rate?: number;
  ton_topup_url?: string;
  wallet_available?: boolean;
  wallet_staking?: boolean;
  news_feed?: string;
  wallet_transfer_min_nanos?: number;
  wallet_gasless_daily_transfers?: number;
  wallet_card_bg_gifts?: string[];
  old_wallet_bot_username?: string;
  poll_answers_max?: number;
  poll_close_period_max?: number;
  poll_countries_max?: number;
  phone_country_iso2?: string;
  todo_items_max?: number;
  todo_title_length_max?: number;
  todo_item_length_max?: number;
  quote_length_max?: number;
  ignore_restriction_reasons?: string[];
  need_age_video_verification?: boolean;
  verify_age_bot_username?: string;
  music_search_username?: string;
  verify_age_country?: string;
  verify_age_min?: number;
  message_typing_draft_ttl?: number;
  message_primary_edited_date?: boolean;
  contact_note_length_limit?: number;
  rich_message_length_limit?: number;
  rich_message_max_blocks?: number;
  rich_message_max_depth?: number;
  rich_message_max_media?: number;
  rich_message_max_table_cols?: number;
  whitelisted_bots?: string[];
  settings_display_passkeys?: boolean;
  passkeys_account_passkeys_max?: number;
  aicompose_tone_examples_num?: number;
  aicompose_tone_title_length_max?: number;
  aicompose_tone_prompt_length_max?: number;
  bot_allowed_suffixes?: string[];
}

function buildEmojiSounds(appConfig: GramJsAppConfig) {
  const { emojies_sounds } = appConfig;
  return emojies_sounds ? Object.keys(emojies_sounds).reduce((acc: Record<string, string>, key) => {
    const l = emojies_sounds[key];
    localDb.documents[l.id] = new GramJs.Document({
      id: BigInt(l.id),
      accessHash: BigInt(l.access_hash),
      dcId: 1,
      mimeType: 'audio/ogg',
      fileReference: new Uint8Array(0),
      size: 0n,
    } as GramJs.Document);

    acc[key] = l.id;
    return acc;
  }, {}) : {};
}

function buildDiceEmojiesSuccess(appConfig: GramJsAppConfig) {
  const { emojies_send_dice_success } = appConfig;
  return emojies_send_dice_success ? Object.entries(emojies_send_dice_success).reduce((acc, [key, value]) => {
    acc[key] = {
      value: value.value,
      frameStart: value.frame_start,
    };
    return acc;
  }, {} as ApiAppConfig['diceEmojiesSuccess']) : {};
}

function getLimit(appConfig: GramJsAppConfig, key: Limit, fallbackKey: ApiLimitType) {
  const defaultLimit = appConfig[`${key}_default`] || DEFAULT_LIMITS[fallbackKey][0];
  const premiumLimit = appConfig[`${key}_premium`] || DEFAULT_LIMITS[fallbackKey][1];
  return [defaultLimit, premiumLimit] as const;
}

// The config is JSON, so nanotons arrive as doubles and only whole values are taken
function buildNanotons(value?: number) {
  return value !== undefined && Number.isInteger(value) ? BigInt(value) : undefined;
}

export function buildAppConfig(json: GramJs.TypeJSONValue, hash: number): ApiAppConfig {
  const appConfig = buildJson(json) as GramJsAppConfig;

  const config: Partial<ApiAppConfig> = {
    emojiSounds: buildEmojiSounds(appConfig),
    seenByMaxChatMembers: appConfig.chat_read_mark_size_threshold,
    seenByExpiresAt: appConfig.chat_read_mark_expire_period,
    readDateExpiresAt: appConfig.pm_read_date_expire_period,
    autologinDomains: appConfig.autologin_domains || [],
    urlAuthDomains: appConfig.url_auth_domains || [],
    whitelistedDomains: appConfig.whitelisted_domains || [],
    webAppAllowedProtocols: appConfig.web_app_allowed_protocols,
    areWidgetsDisabled: appConfig.web_widgets_disabled,
    maxUniqueReactions: appConfig.reactions_uniq_max,
    premiumBotUsername: appConfig.premium_bot_username,
    premiumInvoiceSlug: appConfig.premium_invoice_slug,
    premiumPromoOrder: appConfig.premium_promo_order as ApiPremiumSection[],
    isPremiumPurchaseBlocked: appConfig.premium_purchase_blocked,
    isGiveawayGiftsPurchaseAvailable: appConfig.giveaway_gifts_purchase_available,
    defaultEmojiStatusesStickerSetId: appConfig.default_emoji_statuses_stickerset_id,
    topicsPinnedLimit: appConfig.topics_pinned_limit,
    hiddenMembersMinCount: appConfig.hidden_members_group_size_min,
    giveawayAddPeersMax: appConfig.giveaway_add_peers_max,
    giveawayBoostsPerPremium: appConfig.giveaway_boosts_per_premium,
    giveawayCountriesMax: appConfig.giveaway_countries_max,
    boostsPerSentGift: appConfig.boosts_per_sent_gift,
    canDisplayAutoarchiveSetting: appConfig.autoarchive_setting_available,
    limits: {
      uploadMaxFileparts: getLimit(appConfig, 'upload_max_fileparts', 'uploadMaxFileparts'),
      stickersFaved: getLimit(appConfig, 'stickers_faved_limit', 'stickersFaved'),
      savedGifs: getLimit(appConfig, 'saved_gifs_limit', 'savedGifs'),
      dialogFiltersChats: getLimit(appConfig, 'dialog_filters_chats_limit', 'dialogFiltersChats'),
      dialogFilters: getLimit(appConfig, 'dialog_filters_limit', 'dialogFilters'),
      dialogFolderPinned: getLimit(appConfig, 'dialogs_pinned_limit', 'dialogFolderPinned'),
      messageLength: getLimit(appConfig, 'message_length_limit', 'messageLength'),
      captionLength: getLimit(appConfig, 'caption_length_limit', 'captionLength'),
      channels: getLimit(appConfig, 'channels_limit', 'channels'),
      channelsPublic: getLimit(appConfig, 'channels_public_limit', 'channelsPublic'),
      aboutLength: getLimit(appConfig, 'about_length_limit', 'aboutLength'),
      chatlistInvites: getLimit(appConfig, 'chatlist_invites_limit', 'chatlistInvites'),
      chatlistJoined: getLimit(appConfig, 'chatlist_joined_limit', 'chatlistJoined'),
      recommendedChannels: getLimit(appConfig, 'recommended_channels_limit', 'recommendedChannels'),
      savedDialogsPinned: getLimit(appConfig, 'saved_dialogs_pinned_limit', 'savedDialogsPinned'),
      maxReactions: getLimit(appConfig, 'reactions_user_max', 'maxReactions'),
      moreAccounts: DEFAULT_LIMITS.moreAccounts,
      aiComposeToneSaved: getLimit(appConfig, 'aicompose_tone_saved_limit', 'aiComposeToneSaved'),
      botsCreate: getLimit(appConfig, 'bots_create_limit', 'botsCreate'),
      storyCaptionLength: getLimit(appConfig, 'story_caption_length_limit', 'storyCaptionLength'),
      storiesExpiring: getLimit(appConfig, 'story_expiring_limit', 'storiesExpiring'),
      storiesWeekly: getLimit(appConfig, 'stories_sent_weekly_limit', 'storiesWeekly'),
      storiesMonthly: getLimit(appConfig, 'stories_sent_monthly_limit', 'storiesMonthly'),
      storySuggestedReactions: getLimit(appConfig, 'stories_suggested_reactions_limit', 'storySuggestedReactions'),
    },
    richMessageLengthLimit: appConfig.rich_message_length_limit ?? DEFAULT_APP_CONFIG.richMessageLengthLimit,
    richMessageMaxBlocks: appConfig.rich_message_max_blocks ?? DEFAULT_APP_CONFIG.richMessageMaxBlocks,
    richMessageMaxDepth: appConfig.rich_message_max_depth ?? DEFAULT_APP_CONFIG.richMessageMaxDepth,
    richMessageMaxMedia: appConfig.rich_message_max_media ?? DEFAULT_APP_CONFIG.richMessageMaxMedia,
    richMessageMaxTableColumns: appConfig.rich_message_max_table_cols
      ?? DEFAULT_APP_CONFIG.richMessageMaxTableColumns,
    contactNoteLimit: appConfig.contact_note_length_limit,
    hash,
    storyViewersExpirePeriod: appConfig.story_viewers_expire_period,
    storyChangelogUserId: appConfig.stories_changelog_user_id?.toString(),
    maxPinnedStoriesCount: appConfig.stories_pinned_to_top_count_max,
    storiesPosting: appConfig.stories_posting ?? DEFAULT_APP_CONFIG.storiesPosting,
    storiesEntities: appConfig.stories_entities ?? DEFAULT_APP_CONFIG.storiesEntities,
    storyLinksLimit: appConfig.stories_area_url_max ?? DEFAULT_APP_CONFIG.storyLinksLimit,
    weatherSearchUsername: appConfig.weather_search_username ?? DEFAULT_APP_CONFIG.weatherSearchUsername,
    groupTranscribeLevelMin: appConfig.group_transcribe_level_min,
    channelLinkIconLevelMin: appConfig.channel_bg_icon_level_min,
    channelProfileIconLevelMin: appConfig.channel_profile_bg_icon_level_min,
    channelEmojiStatusLevelMin: appConfig.channel_emoji_status_level_min,
    channelWallpaperLevelMin: appConfig.channel_wallpaper_level_min,
    channelCustomWallpaperLevelMin: appConfig.channel_custom_wallpaper_level_min,
    groupProfileIconLevelMin: appConfig.group_profile_bg_icon_level_min,
    groupEmojiStatusLevelMin: appConfig.group_emoji_status_level_min,
    groupWallpaperLevelMin: appConfig.group_wallpaper_level_min,
    groupCustomWallpaperLevelMin: appConfig.group_custom_wallpaper_level_min,
    groupEmojiStickersLevelMin: appConfig.group_emoji_stickers_level_min,
    speechToText: buildSpeechToTextAvailability(appConfig.speech_to_text),
    canLimitNewMessagesWithoutPremium: appConfig.new_noncontact_peers_require_premium_without_ownpremium,
    starsPaidMessagesAvailable: appConfig.stars_paid_messages_available,
    starsPaidMessageCommissionPermille: appConfig.stars_paid_message_commission_permille,
    starsPaidMessageAmountMax: appConfig.stars_paid_message_amount_max,
    starsUsdWithdrawRateX1000: appConfig.stars_usd_withdraw_rate_x1000,
    starsUsdSellRateX1000: appConfig.stars_usd_sell_rate_x1000,
    bandwidthPremiumNotifyPeriod: appConfig.upload_premium_speedup_notify_period,
    bandwidthPremiumUploadSpeedup: appConfig.upload_premium_speedup_upload,
    bandwidthPremiumDownloadSpeedup: appConfig.upload_premium_speedup_download,
    channelRestrictAdsLevelMin: appConfig.channel_restrict_sponsored_level_min,
    channelAutoTranslationLevelMin: appConfig.channel_autotranslation_level_min,
    paidReactionMaxAmount: appConfig.stars_paid_reaction_amount_max,
    isChannelRevenueWithdrawalEnabled: appConfig.channel_revenue_withdrawal_enabled,
    isStarsGiftEnabled: appConfig.stars_gifts_enabled,
    starGiftMaxMessageLength: appConfig.stargifts_message_length_max,
    starGiftMaxConvertPeriod: appConfig.stargifts_convert_period_max,
    starRefStartPrefixes: appConfig.starref_start_param_prefixes,
    tonExplorerUrl: appConfig.ton_blockchain_explorer_url,
    savedGiftPinLimit: appConfig.stargifts_pinned_to_top_limit,
    freezeSinceDate: appConfig.freeze_since_date,
    freezeUntilDate: appConfig.freeze_until_date,
    freezeAppealUrl: appConfig.freeze_appeal_url,
    starsStargiftResaleAmountMin: appConfig.stars_stargift_resale_amount_min,
    starsStargiftResaleAmountMax: appConfig.stars_stargift_resale_amount_max,
    starsStargiftResaleCommissionPermille: appConfig.stars_stargift_resale_commission_permille,
    stargiftsCraftAttributePermilles: appConfig.stargifts_craft_attribute_permilles,
    tonStargiftResaleAmountMin: buildNanotons(appConfig.ton_stargift_resale_amount_min),
    tonStargiftResaleAmountMax: buildNanotons(appConfig.ton_stargift_resale_amount_max),
    tonStargiftResaleCommissionPermille: appConfig.ton_stargift_resale_commission_permille,
    isStarGiftFixedSaleEnabled: appConfig.stargifts_fixed_sale_enabled,
    isStarGiftFragmentResaleEnabled: appConfig.stargifts_fragment_resale_enabled,
    // Enabled unless the config turns it off, as in Telegram Desktop
    isStarGiftOnchainOfferEnabled: appConfig.onchain_stargift_offers_enabled ?? true,
    starGiftTonResale: appConfig.stargifts_ton_resale ?? 'default',
    starGiftStarsResale: appConfig.stargifts_stars_resale ?? 'default',
    starGiftsMergedResaleCollectionsLimit: appConfig.stargifts_merged_resale_collections_limit,
    starsSuggestedPostAmountMax: appConfig.stars_suggested_post_amount_max,
    starsSuggestedPostAmountMin: appConfig.stars_suggested_post_amount_min,
    starsSuggestedPostCommissionPermille: appConfig.stars_suggested_post_commission_permille,
    starsSuggestedPostAgeMin: appConfig.stars_suggested_post_age_min,
    starsSuggestedPostFutureMax: appConfig.stars_suggested_post_future_max,
    starsSuggestedPostFutureMin: appConfig.stars_suggested_post_future_min,
    noForwardsRequestExpirePeriod: appConfig.no_forwards_request_expire_period,
    tonSuggestedPostCommissionPermille: appConfig.ton_suggested_post_commission_permille,
    tonSuggestedPostAmountMax: buildNanotons(appConfig.ton_suggested_post_amount_max),
    tonSuggestedPostAmountMin: buildNanotons(appConfig.ton_suggested_post_amount_min),
    tonUsdRate: appConfig.ton_usd_rate,
    tonTopupUrl: appConfig.ton_topup_url,
    isWalletAvailable: appConfig.wallet_available,
    isWalletStakingAvailable: appConfig.wallet_staking,
    newsFeed: appConfig.news_feed,
    walletTransferMinNanos: buildNanotons(appConfig.wallet_transfer_min_nanos),
    walletGaslessDailyTransfers: appConfig.wallet_gasless_daily_transfers,
    walletCardBackgroundCollections: appConfig.wallet_card_bg_gifts,
    oldWalletBotUsername: appConfig.old_wallet_bot_username,
    pollMaxAnswers: appConfig.poll_answers_max,
    pollClosePeriodMax: appConfig.poll_close_period_max,
    pollCountriesMax: appConfig.poll_countries_max,
    phoneCountryIso2: appConfig.phone_country_iso2,
    todoItemsMax: appConfig.todo_items_max,
    todoTitleLengthMax: appConfig.todo_title_length_max,
    todoItemLengthMax: appConfig.todo_item_length_max,
    quoteLengthMax: appConfig.quote_length_max,
    ignoreRestrictionReasons: appConfig.ignore_restriction_reasons,
    needAgeVideoVerification: appConfig.need_age_video_verification,
    verifyAgeBotUsername: appConfig.verify_age_bot_username,
    musicSearchUsername: appConfig.music_search_username,
    verifyAgeCountry: appConfig.verify_age_country,
    verifyAgeMin: appConfig.verify_age_min,
    typingDraftTtl: appConfig.message_typing_draft_ttl,
    isMessagePrimaryEditedDateEnabled: appConfig.message_primary_edited_date,
    whitelistedBotIds: appConfig.whitelisted_bots,
    arePasskeysAvailable: appConfig.settings_display_passkeys,
    passkeysMaxCount: appConfig.passkeys_account_passkeys_max,
    diceEmojies: appConfig.emojies_send_dice,
    diceEmojiesSuccess: buildDiceEmojiesSuccess(appConfig),
    aiComposeToneExamplesNum: appConfig.aicompose_tone_examples_num,
    aiComposeToneTitleLengthMax: appConfig.aicompose_tone_title_length_max,
    aiComposeTonePromptLengthMax: appConfig.aicompose_tone_prompt_length_max,
    botAllowedSuffixes: appConfig.bot_allowed_suffixes,
  };

  return {
    ...DEFAULT_APP_CONFIG,
    ...omitUndefined(config),
  };
}

// Absent means enabled, an unknown value means disabled
function buildSpeechToTextAvailability(value?: string): ApiAppConfig['speechToText'] {
  if (value === undefined) return 'enabled';
  return value === 'enabled' || value === 'premium' ? value : 'disabled';
}
