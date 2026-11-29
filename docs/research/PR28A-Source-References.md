# PR28A source reference register

Each reference was reviewed or attempted on **2026-11-29 HKT**. Section names describe where to verify the summarized points. A redirect, timeout or indexed result is recorded where it limits direct verification. Links refer to provider or publisher sources.

## YouTube

| ID | Document and section | Evidence supported |
| --- | --- | --- |
| Y01 | [Search: list](https://developers.google.com/youtube/data/reference/rest/v3/search/list), quota, filters, response | Separate search bucket, types, relevance hints, publication filters and page tokens. |
| Y02 | [Videos: list](https://developers.google.com/youtube/data/reference/rest/v3/videos/list), quota and parts | One standard unit, ID lookup, public metadata/statistics/status parts. |
| Y03 | [Channels: list](https://developers.google.com/youtube/data/reference/rest/v3/channels/list), quota, authorization and parts | One standard unit, public ID lookup and owner-restricted operations. |
| Y04 | [Quota Calculator](https://developers.google.com/youtube/data/determine_quota_cost), introduction and list-method costs | Three default quota pools, daily reset, per-page and invalid request cost. |
| Y05 | [Implement authorization](https://developers.google.com/youtube/data/guides/authentication), credential types (legacy registering URL redirects) | API key for public requests, OAuth for private user data. |
| Y06 | [Videos resource](https://developers.google.com/youtube/data/reference/rest/v3/videos), snippet and statistics | Date, channel, language metadata, view/like/comment definitions, Shorts view semantics. |
| Y07 | [Channels resource](https://developers.google.com/youtube/data/reference/rest/v3/channels), contentDetails and statistics | Uploads playlist, rounded and hidden subscriber information. |
| Y08 | [Developer Policies](https://developers.google.com/youtube/terms/developer-policies), III.D, III.E.2–6, III.F and III.G | Credential/quota rules, consent, aggregation, storage, revocation/deletion, derivation, display, scraping and redistribution. |
| Y09 | [Complying with YouTube’s Developer Policies](https://developers.google.com/youtube/terms/developer-policies-guide), metric examples, branding, additional policies | Distinguish independent data, audit/approval workflow from 1 June 2026. |
| Y10 | [Additional policies for derived metrics and data storage](https://developers.google.com/youtube/terms/derived-metrics-policy), amendment, metrics and Data Storage | Scope of accepted use and extended eligible statistics retention. |
| Y11 | [YouTube Analytics Channel Reports](https://developers.google.com/youtube/analytics/channel_reports), authorization and report tables | Owner queries and compatible dimensions/metrics by report type. |
| Y12 | [Analytics and Reporting authorization](https://developers.google.com/youtube/reporting/guides/authorization), OAuth models and scopes | Owner/content-owner authorization and verification. |
| Y13 | [YouTube API Services Terms of Service](https://developers.google.com/youtube/terms/api-services-terms-of-service), licence and restrictions | Use of services under the agreement, not a standalone grant to Harbourline. |
| Y14 | [YouTube Data API revision history](https://developers.google.com/youtube/data/revision_history), 16 November 2026 and 26 March 2025 | Public co-views across formats and historical Shorts starts/replays change. |
| Y15 | [YouTube Branding Guidelines](https://developers.google.com/youtube/terms/branding-guidelines) and [PlaylistItems: list](https://developers.google.com/youtube/data/reference/rest/v3/playlistItems/list) | Attribution on display and official uploads-list request/standard quota. |

## Meta

| ID | Document and section | Evidence supported |
| --- | --- | --- |
| I01 | [Instagram Platform](https://developers.facebook.com/documentation/instagram-platform), APIs (legacy docs redirect) | Current three login integration choices for professional accounts. |
| I02 | [Instagram API with Facebook Login](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-facebook-login), overview and limitations | Linked Page, professional accounts, consumer exclusion. |
| I03 | [Instagram API with Instagram Login](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login), overview and limitations | Professional accounts without a Page, different scopes, own-media insights. |
| I04 | [Unified Login overview](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login) and [Get started](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/get-started), prerequisites, asset selection and token exchange | New integrations, business portfolio, configuration and Business Integration System User token. |
| I05 | [Business Discovery guide](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-facebook-login/business-discovery), limitations and examples | Facebook and Unified listed, known professional username, age-gated excluded, v27 example. |
| I06 | [Business Discovery endpoint](https://developers.facebook.com/documentation/instagram-platform/instagram-graph-api/reference/ig-user/business_discovery), reading, requirements and fields | Permissions, username and fields. Endpoint labels Facebook Login only. Reconcile with I05 in approved app. |
| I07 | [Hashtag Search](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-facebook-login/hashtag-search), limitations and endpoints (legacy URL redirects) | 30 unique hashtags in seven days, top/recent media and restricted identity fields. |
| I08 | [Instagram Platform insights](https://developers.facebook.com/documentation/instagram-platform/insights), requirements and limitations (legacy URL redirects) | Permissions, Advanced/Standard Access, owners, thresholds, 90-day source availability, missing results. |
| I09 | [IG Media](https://developers.facebook.com/documentation/instagram-platform/reference/instagram-media), limitations and fields | Types, permalink, timestamp, hidden/missing counters and view definitions. |
| I10 | [Instagram Media Insights](https://developers.facebook.com/documentation/instagram-platform/reference/instagram-media/insights), metrics and periods | Owner metrics, media eligibility and reporting semantics. The [Instagram Account Insights reference](https://developers.facebook.com/documentation/instagram-platform/api-reference/instagram-user/insights), requirements and metrics, documents aggregate cohorts and the current scope table. |
| I11 | [App Review process](https://developers.facebook.com/documentation/resp-plat-initiatives/individual-processes/app-review), overview (legacy URL redirects) | Review of permissions and approved use. |
| I12 | [Graph API changelog](https://developers.facebook.com/documentation/development/graph-api/changelog), versioned changes (legacy URL redirects) | Latest version listed as v27.0, pin and test version. |
| I13 | [Graph API Rate Limits](https://developers.facebook.com/docs/graph-api/overview/rate-limiting/), Instagram Platform and usage headers | Platform versus BUC quotas, throttling and observability. |
| I14 | [Automated Data Collection Terms](https://www.facebook.com/legal/automated_data_collection_terms) and [Platform Terms](https://developers.facebook.com/terms/) | Login/temporary block and HTTP 429 respectively. Current full terms could not be verified directly. Required before provider use. |
| I15 | [How We Combat Scraping](https://about.fb.com/news/2021/04/how-we-combat-scraping/amp/), permitted versus unauthorized scraping | Official confirmation that prior permission matters. |
| I16 | [Meta Platform Terms update](https://about.fb.com/news/2020/07/improving-data-limits-simplifying-terms/), sharing and deletion | Official historical summary of purpose, sharing and deletion controls. Current terms still required. |

## Alternative sources

| ID | Document and section | Evidence supported |
| --- | --- | --- |
| S01 | [About McFatty](https://mcfattyhk.com/about-mcfatty/), creator/channel description | Self-published Hong Kong identity and separate Cantonese and English channels. |
| S02 | [McFattyHK](https://mcfattyhk.com/), recent posts and [linked terms](https://mcfattyhk.com/6257-2/) | Recipe links. Linked terms timed out, no ingestion rights verified. |
| S03 | [McFatty channel](https://www.youtube.com/channel/UCVvdX8wGBmCM9KerhiVu_Ig), creator description and content listing | Publisher website/profile correlation and local restaurant lead. No acquisition or verified sample count. |
| S04 | [Connector Club food profile](https://connector.cc/kol-list/hk/profile/yesahwilltv-mfxh/) | Cantonese/value-focused food lead and YouTube coverage claimed by the directory. |
| S05 | [Connector Club personal care](https://connector.cc/kol-list/hk/personal-care/) | Hong Kong Instagram/Cantonese skincare leads claimed by the directory. |
| S06 | [Connector Club platform](https://connector.cc/), Influencer Intelligence | Vendor-described first-party metrics and partnership workflow. |
| S07 | [Connector Club Terms & Conditions](https://www.connector.cc/terms-conditions/), §§6, 11 | Prior written permission for content use/copy/distribution and YouTube terms where applicable. |
| S08 | [she communications NIVEA sunscreen case](https://www.shecommunications.com/our-works/nivea-cecillia), Campaign and Channels | Historical HK sunscreen work on Instagram/Facebook, potential partner lead. |
| S09 | [Instagram Creator Marketplace announcement](https://about.fb.com/news/2024/02/creator-marketplace-for-brands-and-creators-to-collaborate-on-instagram/), Join and Find the Right Match | Native discovery, creator portfolios and professional account workflow. |
| S10 | [Meta Creator Marketplace expansion](https://about.fb.com/br/news/2026/03/da-cultura-aos-negocios-como-a-ia-esta-impulsionando-conexoes-personalizadas-e-crescimento/), note 7 | Widely available brand workflow. Actual pilot access unverified. |
| S11 | [Wikidata:Licensing](https://www.wikidata.org/wiki/Wikidata:Licensing), Official policy | Main-namespace structured data CC0. |
| S12 | [Wikimedia API Usage Guidelines](https://foundation.wikimedia.org/wiki/Policy:Wikimedia_Foundation_API_Usage_Guidelines) | Identified, bounded clients and responsible API use. |
| S13 | [Commons:Licensing](https://commons.wikimedia.org/wiki/Commons:Licensing) and [Reuse guidance](https://commons.wikimedia.org/wiki/Commons:Reusing_content_outside_Wikimedia) | File-level rights, attribution and licence compliance. |
| S14 | [Explore Trending now](https://support.google.com/trends/answer/3076011?hl=en), Export | Official RSS distribution. |
| S15 | [Google Trends data FAQ](https://support.google.com/trends/answer/4365533?hl=en), normalization | Relative search interest, not creator or audience performance. |
| S16 | [Trending Now Hong Kong RSS](https://trends.google.com/trending/rss?geo=HK) | Official endpoint candidate. Documentation browser refused the XML media type. No trend feed was ingested here. |

## Hong Kong privacy

| ID | Document and section | Evidence supported |
| --- | --- | --- |
| P01 | [PCPD media statement of 13 August 2013](https://www.pcpd.org.hk/english/news_events/media_statements/press_20130813a.html) | Indexed official statement was readable. Direct fetch returned no rendered text. Public availability does not amount to consent for new purposes. |
| P02 | [PCPD Guidance on Use of Personal Data Obtained from the Public Domain](https://www.pcpd.org.hk/english/resources_centre/publications/guidance/files/GN_public_domain_e.pdf), pp. 1–2, 6–8 | DPP1/DPP3, purpose, fair collection, expectations, exemptions, minimization, accuracy and rights. |
| P03 | [PCPD Guidance on Preparing Personal Information Collection Statement and Privacy Policy Statement](https://www.pcpd.org.hk/misc/dpoc/files/pics_and_pps.pdf), DPP summary and notice | Participant information and privacy notice topics. |
