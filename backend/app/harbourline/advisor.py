import csv
import hashlib
import html
import io
import json
import math
import re
from datetime import UTC, datetime
from statistics import median, pstdev
from typing import Any

import httpx

from app.config import settings
from app.core.live_discovery import parse_published_age_days
from app.harbourline.market_intel import build_market_intelligence, canonical_creator_key
from app.harbourline.optimizer import (
    EligiblePlacement,
    compute_scenario_metrics,
    optimize_budget_dp,
)
from app.models import AcceptedRecord, AIInsight, CommercialEvidence, utcnow

GOOGLE_TRENDS_CATEGORIES: list[dict[str, Any]] = [
    {
        "id": "Dining",
        "name": "Food & Drink",
        "label_zh": "飲食與餐廳",
        "cpm_hkd": 180,
        "base_ctr": 0.018,
        "base_cvr": 0.032,
        "avg_order_hkd": 280.0,
        "margin": 0.55,
        "best_platform": "YouTube",
        "formats": ["Dedicated Cantonese Food Review (8–12 min)", "Neighbourhood Top-5 Tour"],
    },
    {
        "id": "Skincare",
        "name": "Beauty & Fitness",
        "label_zh": "美容護膚與個人護理",
        "cpm_hkd": 240,
        "base_ctr": 0.016,
        "base_cvr": 0.028,
        "avg_order_hkd": 420.0,
        "margin": 0.65,
        "best_platform": "Instagram",
        "formats": ["Before/After Wear-Test Reel (45–60s)", "Humid HK Routine Breakdown"],
    },
    {
        "id": "Tech",
        "name": "Computers & Electronics",
        "label_zh": "電腦、數碼與電子產品",
        "cpm_hkd": 260,
        "base_ctr": 0.022,
        "base_cvr": 0.022,
        "avg_order_hkd": 1200.0,
        "margin": 0.40,
        "best_platform": "YouTube",
        "formats": ["Hands-On Unboxing & Benchmark Video", "Real-World Comparison"],
    },
    {
        "id": "Fashion",
        "name": "Shopping & Apparel",
        "label_zh": "時尚穿搭與購物",
        "cpm_hkd": 210,
        "base_ctr": 0.015,
        "base_cvr": 0.025,
        "avg_order_hkd": 650.0,
        "margin": 0.60,
        "best_platform": "Instagram",
        "formats": ["Lookbook & Styling Reels", "Seasonal Try-On Haul"],
    },
    {
        "id": "Fitness",
        "name": "Sports & Fitness",
        "label_zh": "運動、健身與體能",
        "cpm_hkd": 195,
        "base_ctr": 0.017,
        "base_cvr": 0.026,
        "avg_order_hkd": 500.0,
        "margin": 0.58,
        "best_platform": "YouTube",
        "formats": ["30-Day Challenge Vlog", "Beginner Routine Integration"],
    },
    {
        "id": "Travel",
        "name": "Travel & Hospitality",
        "label_zh": "旅遊、酒店與 Staycation",
        "cpm_hkd": 200,
        "base_ctr": 0.019,
        "base_cvr": 0.020,
        "avg_order_hkd": 1500.0,
        "margin": 0.45,
        "best_platform": "YouTube",
        "formats": ["Full Itinerary Vlog", "Weekend Getaway Guide"],
    },
    {
        "id": "Arts & Entertainment",
        "name": "Arts & Entertainment",
        "label_zh": "藝術與娛樂",
        "cpm_hkd": 170,
        "base_ctr": 0.019,
        "base_cvr": 0.024,
        "avg_order_hkd": 380.0,
        "margin": 0.60,
        "best_platform": "YouTube",
        "formats": ["Behind-the-Scenes Feature", "Event & Exhibition Walkthrough"],
    },
    {
        "id": "Autos & Vehicles",
        "name": "Autos & Vehicles",
        "label_zh": "汽車與交通工具",
        "cpm_hkd": 290,
        "base_ctr": 0.021,
        "base_cvr": 0.015,
        "avg_order_hkd": 2800.0,
        "margin": 0.35,
        "best_platform": "YouTube",
        "formats": ["HK Road Test & Spec Review", "Owner Cost Breakdown"],
    },
    {
        "id": "Books & Literature",
        "name": "Books & Literature",
        "label_zh": "書籍與閱讀",
        "cpm_hkd": 160,
        "base_ctr": 0.018,
        "base_cvr": 0.030,
        "avg_order_hkd": 220.0,
        "margin": 0.55,
        "best_platform": "YouTube",
        "formats": ["Book Summary & Key Takeaways", "Monthly Reading List"],
    },
    {
        "id": "Business & Industrial",
        "name": "Business & Industrial",
        "label_zh": "商業與 B2B 服務",
        "cpm_hkd": 310,
        "base_ctr": 0.020,
        "base_cvr": 0.018,
        "avg_order_hkd": 2400.0,
        "margin": 0.65,
        "best_platform": "YouTube",
        "formats": ["Case Study Deep Dive", "Workflow Productivity Demo"],
    },
    {
        "id": "Finance",
        "name": "Finance & Investing",
        "label_zh": "理財、投資與信用卡",
        "cpm_hkd": 340,
        "base_ctr": 0.024,
        "base_cvr": 0.022,
        "avg_order_hkd": 1800.0,
        "margin": 0.70,
        "best_platform": "YouTube",
        "formats": ["Fee & Rebate Comparison Breakdown", "Step-by-Step Account Tutorial"],
    },
    {
        "id": "Games",
        "name": "Games & Esports",
        "label_zh": "遊戲與電競",
        "cpm_hkd": 165,
        "base_ctr": 0.023,
        "base_cvr": 0.027,
        "avg_order_hkd": 350.0,
        "margin": 0.62,
        "best_platform": "YouTube",
        "formats": ["Live Gameplay & First Impressions", "Pro Tips & Gear Integration"],
    },
    {
        "id": "Health",
        "name": "Health & Wellness",
        "label_zh": "健康、保健品與醫療",
        "cpm_hkd": 250,
        "base_ctr": 0.017,
        "base_cvr": 0.028,
        "avg_order_hkd": 580.0,
        "margin": 0.62,
        "best_platform": "YouTube",
        "formats": ["Ingredient & Science Explainer", "30-Day Wellness Diary"],
    },
    {
        "id": "Hobbies & Leisure",
        "name": "Hobbies & Leisure",
        "label_zh": "興趣、攝影與手作",
        "cpm_hkd": 185,
        "base_ctr": 0.019,
        "base_cvr": 0.025,
        "avg_order_hkd": 520.0,
        "margin": 0.55,
        "best_platform": "YouTube",
        "formats": ["Workshop & Gear Showcase", "Beginner Starter Kit Guide"],
    },
    {
        "id": "Home & Garden",
        "name": "Home & Living",
        "label_zh": "家居、裝修與生活家電",
        "cpm_hkd": 225,
        "base_ctr": 0.018,
        "base_cvr": 0.023,
        "avg_order_hkd": 980.0,
        "margin": 0.50,
        "best_platform": "YouTube",
        "formats": ["HK Small-Flat Makeover Tour", "Appliance Long-Term Review"],
    },
    {
        "id": "Internet & Telecom",
        "name": "Internet & Telecom",
        "label_zh": "網絡、電訊與 SaaS",
        "cpm_hkd": 270,
        "base_ctr": 0.021,
        "base_cvr": 0.024,
        "avg_order_hkd": 760.0,
        "margin": 0.72,
        "best_platform": "YouTube",
        "formats": ["Speed & Coverage Field Test", "Plan Value Comparison"],
    },
    {
        "id": "Jobs & Education",
        "name": "Jobs & Education",
        "label_zh": "進修、語言與職場技能",
        "cpm_hkd": 230,
        "base_ctr": 0.020,
        "base_cvr": 0.026,
        "avg_order_hkd": 1100.0,
        "margin": 0.70,
        "best_platform": "YouTube",
        "formats": ["Skill Roadmap & Course Review", "Career Transition Q&A"],
    },
    {
        "id": "Law & Government",
        "name": "Law & Professional Services",
        "label_zh": "法律與專業諮詢",
        "cpm_hkd": 300,
        "base_ctr": 0.016,
        "base_cvr": 0.018,
        "avg_order_hkd": 2200.0,
        "margin": 0.65,
        "best_platform": "YouTube",
        "formats": ["Plain-Language FAQ Explainer", "Case Checklist Breakdown"],
    },
    {
        "id": "News",
        "name": "News & Current Affairs",
        "label_zh": "新聞與時事資訊",
        "cpm_hkd": 190,
        "base_ctr": 0.017,
        "base_cvr": 0.019,
        "avg_order_hkd": 360.0,
        "margin": 0.55,
        "best_platform": "HK Media",
        "formats": ["Sponsored Editorial Feature", "Weekly Trend Digest"],
    },
    {
        "id": "Online Communities",
        "name": "Online Communities & Parenting",
        "label_zh": "親子、社群與生活討論",
        "cpm_hkd": 195,
        "base_ctr": 0.018,
        "base_cvr": 0.029,
        "avg_order_hkd": 480.0,
        "margin": 0.58,
        "best_platform": "Threads",
        "formats": ["Community Poll & Honest Review", "Parenting Daily Vlog"],
    },
    {
        "id": "People & Society",
        "name": "People & Lifestyle",
        "label_zh": "人物訪談與生活態度",
        "cpm_hkd": 190,
        "base_ctr": 0.016,
        "base_cvr": 0.022,
        "avg_order_hkd": 450.0,
        "margin": 0.58,
        "best_platform": "Instagram",
        "formats": ["Day-in-the-Life Integration", "Founder Interview Feature"],
    },
    {
        "id": "Pets & Animals",
        "name": "Pets & Animals",
        "label_zh": "寵物與毛孩用品",
        "cpm_hkd": 175,
        "base_ctr": 0.021,
        "base_cvr": 0.031,
        "avg_order_hkd": 420.0,
        "margin": 0.58,
        "best_platform": "Instagram",
        "formats": ["Pet Taste-Test & Grooming Reel", "Vet-Backed Care Tips"],
    },
    {
        "id": "Real Estate",
        "name": "Real Estate & Property",
        "label_zh": "地產、租樓與置業",
        "cpm_hkd": 320,
        "base_ctr": 0.019,
        "base_cvr": 0.014,
        "avg_order_hkd": 3200.0,
        "margin": 0.50,
        "best_platform": "YouTube",
        "formats": ["District Flat Tour & Price Analysis", "First-Time Buyer Checklist"],
    },
    {
        "id": "Reference",
        "name": "Reference & Productivity",
        "label_zh": "工具、效率與教學資源",
        "cpm_hkd": 220,
        "base_ctr": 0.020,
        "base_cvr": 0.025,
        "avg_order_hkd": 540.0,
        "margin": 0.72,
        "best_platform": "YouTube",
        "formats": ["10-Minute Setup Walkthrough", "Template Showcase"],
    },
    {
        "id": "Science",
        "name": "Science & Sustainability",
        "label_zh": "科學、環保與可持續生活",
        "cpm_hkd": 210,
        "base_ctr": 0.018,
        "base_cvr": 0.022,
        "avg_order_hkd": 480.0,
        "margin": 0.56,
        "best_platform": "YouTube",
        "formats": ["Eco-Test & Lab Breakdown", "Myth-Busting Feature"],
    },
    {
        "id": "Coffee & Beverages",
        "name": "Specialty Coffee & Tea",
        "label_zh": "精品咖啡、茶飲與烘焙",
        "cpm_hkd": 175,
        "base_ctr": 0.019,
        "base_cvr": 0.034,
        "avg_order_hkd": 240.0,
        "margin": 0.62,
        "best_platform": "Instagram",
        "formats": ["Cafe Hopping Reel", "Home Brew Taste Comparison"],
    },
    {
        "id": "Custom",
        "name": "Custom / Other Industry",
        "label_zh": "自訂行業 / 其他",
        "cpm_hkd": 210,
        "base_ctr": 0.018,
        "base_cvr": 0.025,
        "avg_order_hkd": 500.0,
        "margin": 0.55,
        "best_platform": "YouTube",
        "formats": ["深度開箱與實測影片 (8–12 分鐘)", "短片真實體驗與優惠碼推廣 (45–60 秒)"],
    },
]

CATEGORY_SUBCATEGORIES: dict[str, list[dict[str, str]]] = {
    "Dining": [
        {
            "id": "Dining:ChaChaanTeng",
            "name": "Cha Chaan Teng & Dim Sum",
            "label_zh": "茶餐廳 / 點心 / 冰室",
            "suggested_keyword": "深水埗點心",
        },
        {
            "id": "Dining:JapaneseKorean",
            "name": "Japanese & Omakase",
            "label_zh": "日韓料理 / Omakase / 拉麵",
            "suggested_keyword": "香港 Omakase",
        },
        {
            "id": "Dining:HotpotBBQ",
            "name": "Hotpot & BBQ",
            "label_zh": "火鍋 / 燒肉 / 放題",
            "suggested_keyword": "香港打邊爐",
        },
        {
            "id": "Dining:DessertBakery",
            "name": "Dessert & Bakery",
            "label_zh": "甜品 / 烘焙 / 麵包店",
            "suggested_keyword": "香港甜品推介",
        },
    ],
    "Skincare": [
        {
            "id": "Skincare:Hydration",
            "name": "Serums & Masks",
            "label_zh": "保濕精華 / 面膜 / 敏感肌",
            "suggested_keyword": "保濕精華 香港",
        },
        {
            "id": "Skincare:Sunscreen",
            "name": "Sunscreen & Whitening",
            "label_zh": "防曬 / 美白 / 去斑",
            "suggested_keyword": "香港防曬實測",
        },
        {
            "id": "Skincare:Devices",
            "name": "Beauty Devices & MedSpa",
            "label_zh": "家用美容儀 / 醫美療程",
            "suggested_keyword": "美容儀 實測",
        },
        {
            "id": "Skincare:Makeup",
            "name": "Makeup & Cosmetics",
            "label_zh": "底妝 / 彩妝 / 氣墊粉底",
            "suggested_keyword": "香港底妝推介",
        },
    ],
    "Tech": [
        {
            "id": "Tech:Mobile",
            "name": "Smartphones & Tablets",
            "label_zh": "手機 / 平板 / 配件評測",
            "suggested_keyword": "手機評測 香港",
        },
        {
            "id": "Tech:PC",
            "name": "Laptops & PC Hardware",
            "label_zh": "筆電 / 電腦硬件 / 螢幕",
            "suggested_keyword": "手提電腦 推介",
        },
        {
            "id": "Tech:SmartHome",
            "name": "Smart Home & Audio",
            "label_zh": "智能家居 / 耳機 / 音響",
            "suggested_keyword": "無線耳機 實測",
        },
        {
            "id": "Tech:AITools",
            "name": "AI Apps & Productivity",
            "label_zh": "AI 工具 / 軟件教學",
            "suggested_keyword": "AI 工具 教學",
        },
    ],
    "Fashion": [
        {
            "id": "Fashion:Streetwear",
            "name": "Streetwear & Sneakers",
            "label_zh": "街頭潮流 / 波鞋穿搭",
            "suggested_keyword": "香港穿搭 波鞋",
        },
        {
            "id": "Fashion:Office",
            "name": "Workwear & Minimalist",
            "label_zh": "上班穿搭 / 輕奢簡約",
            "suggested_keyword": "OL 穿搭 香港",
        },
        {
            "id": "Fashion:BagsJewelry",
            "name": "Bags, Watches & Jewelry",
            "label_zh": "手袋 / 腕錶 / 飾物",
            "suggested_keyword": "輕奢手袋 推介",
        },
    ],
    "Fitness": [
        {
            "id": "Fitness:Gym",
            "name": "Gym & Strength Training",
            "label_zh": "健身室 / 重訓 / 增肌減脂",
            "suggested_keyword": "香港健身 減脂",
        },
        {
            "id": "Fitness:Running",
            "name": "Running & Hiking",
            "label_zh": "跑步 / 行山 / 戶外裝備",
            "suggested_keyword": "香港行山 裝備",
        },
        {
            "id": "Fitness:YogaPilates",
            "name": "Yoga & Pilates",
            "label_zh": "瑜伽 / 普拉提 / 伸展",
            "suggested_keyword": "普拉提 香港",
        },
    ],
    "Travel": [
        {
            "id": "Travel:JapanKorea",
            "name": "Japan & Korea Travel",
            "label_zh": "日本 / 韓國自由行攻略",
            "suggested_keyword": "東京自由行 香港",
        },
        {
            "id": "Travel:Staycation",
            "name": "HK Staycation & Hotels",
            "label_zh": "香港 Staycation / 酒店自助餐",
            "suggested_keyword": "香港酒店 Staycation",
        },
        {
            "id": "Travel:GreaterBay",
            "name": "Weekend Short Trips",
            "label_zh": "周末短線遊 / 親子旅遊",
            "suggested_keyword": "周末好去處 香港",
        },
    ],
    "Arts & Entertainment": [
        {
            "id": "Arts:Concerts",
            "name": "Concerts & Exhibitions",
            "label_zh": "演唱會 / 展覽 / 文化活動",
            "suggested_keyword": "香港展覽 推介",
        },
        {
            "id": "Arts:FilmMusic",
            "name": "Film, TV & Music",
            "label_zh": "電影影評 / 廣東歌 / 劇集",
            "suggested_keyword": "香港電影 影評",
        },
    ],
    "Autos & Vehicles": [
        {
            "id": "Autos:EV",
            "name": "Electric Vehicles (EV)",
            "label_zh": "電動車 / 充電體驗",
            "suggested_keyword": "香港電動車 試車",
        },
        {
            "id": "Autos:UsedCars",
            "name": "Used Cars & Maintenance",
            "label_zh": "二手車 / 養車保養",
            "suggested_keyword": "香港買車 養車",
        },
    ],
    "Books & Literature": [
        {
            "id": "Books:SelfHelp",
            "name": "Business & Self-Growth",
            "label_zh": "商業思維 / 個人成長書評",
            "suggested_keyword": "好書推介 廣東話",
        },
        {
            "id": "Books:Fiction",
            "name": "Fiction & Local Culture",
            "label_zh": "小說 / 香港文化出版",
            "suggested_keyword": "香港書店 推介",
        },
    ],
    "Business & Industrial": [
        {
            "id": "Business:SME",
            "name": "HK SME & Startups",
            "label_zh": "中小企創業 / 數碼轉型",
            "suggested_keyword": "香港創業 SME",
        },
        {
            "id": "Business:Ecommerce",
            "name": "E-commerce & Retail",
            "label_zh": "網店營運 / 零售方案",
            "suggested_keyword": "香港開網店",
        },
    ],
    "Finance": [
        {
            "id": "Finance:CreditCards",
            "name": "Credit Cards & Miles",
            "label_zh": "信用卡回贈 / 儲里數",
            "suggested_keyword": "香港信用卡 2026",
        },
        {
            "id": "Finance:Investing",
            "name": "Stocks, ETF & MPF",
            "label_zh": "美股港股 / ETF / 強積金",
            "suggested_keyword": "香港投資 ETF",
        },
        {
            "id": "Finance:Insurance",
            "name": "Insurance & Tax",
            "label_zh": "醫療保險 / 扣稅儲蓄",
            "suggested_keyword": "自願醫保 比較",
        },
    ],
    "Games": [
        {
            "id": "Games:Console",
            "name": "Console & PC Gaming",
            "label_zh": "PS5 / Switch / PC 遊戲",
            "suggested_keyword": "遊戲評測 廣東話",
        },
        {
            "id": "Games:Mobile",
            "name": "Mobile Games & Esports",
            "label_zh": "手機遊戲 / 電競裝備",
            "suggested_keyword": "手遊推介 香港",
        },
    ],
    "Health": [
        {
            "id": "Health:Supplements",
            "name": "Vitamins & Supplements",
            "label_zh": "保健品 / 益生菌 / 維他命",
            "suggested_keyword": "香港保健品 推介",
        },
        {
            "id": "Health:Sleep",
            "name": "Sleep & Mental Wellness",
            "label_zh": "睡眠質素 / 減壓養生",
            "suggested_keyword": "改善睡眠 香港",
        },
    ],
    "Hobbies & Leisure": [
        {
            "id": "Hobbies:Photography",
            "name": "Photography & Cameras",
            "label_zh": "攝影 / 相機鏡頭評測",
            "suggested_keyword": "相機評測 香港",
        },
        {
            "id": "Hobbies:Crafts",
            "name": "DIY Crafts & Collectibles",
            "label_zh": "手作工作坊 / 模型玩具",
            "suggested_keyword": "香港手作 工作坊",
        },
    ],
    "Home & Garden": [
        {
            "id": "Home:Renovation",
            "name": "HK Flat Renovation",
            "label_zh": "香港裝修 / 納米樓收納",
            "suggested_keyword": "香港裝修 設計",
        },
        {
            "id": "Home:Appliances",
            "name": "Home Appliances",
            "label_zh": "抽濕機 / 空氣清新機 / 家電",
            "suggested_keyword": "抽濕機 評測 香港",
        },
    ],
    "Internet & Telecom": [
        {
            "id": "Telecom:MobilePlans",
            "name": "5G SIM & Travel eSIM",
            "label_zh": "5G 上台 / 外遊上網卡 eSIM",
            "suggested_keyword": "日本上網卡 香港",
        },
        {
            "id": "Telecom:VPNCloud",
            "name": "VPN, Broadband & SaaS",
            "label_zh": "家居寬頻 / VPN / 雲端工具",
            "suggested_keyword": "香港寬頻 比較",
        },
    ],
    "Jobs & Education": [
        {
            "id": "Edu:Languages",
            "name": "English, Japanese & IELTS",
            "label_zh": "英語 / 日語 / IELTS 進修",
            "suggested_keyword": "學英文 香港",
        },
        {
            "id": "Edu:Career",
            "name": "Career & Tech Upskilling",
            "label_zh": "轉行進修 / 數據分析 / 編程",
            "suggested_keyword": "香港轉行 進修",
        },
    ],
    "Law & Government": [
        {
            "id": "Law:PropertyTax",
            "name": "Property & Estate Law",
            "label_zh": "樓宇買賣 / 遺產規劃諮詢",
            "suggested_keyword": "香港買樓 法律",
        },
        {
            "id": "Law:Corporate",
            "name": "Company Secretarial & Tax",
            "label_zh": "開公司 / 報稅會計服務",
            "suggested_keyword": "香港開公司 報稅",
        },
    ],
    "News": [
        {
            "id": "News:Local",
            "name": "HK Local & Lifestyle News",
            "label_zh": "香港本地生活與消費資訊",
            "suggested_keyword": "香港新店 情報",
        },
        {
            "id": "News:TechBiz",
            "name": "Business & Tech Trends",
            "label_zh": "財經科技趨勢分析",
            "suggested_keyword": "香港科技 趨勢",
        },
    ],
    "Online Communities": [
        {
            "id": "Comm:Parenting",
            "name": "Parenting & Baby Gear",
            "label_zh": "親子好去處 / 母嬰用品",
            "suggested_keyword": "香港親子 好去處",
        },
        {
            "id": "Comm:Deals",
            "name": "HK Deals & Promo Codes",
            "label_zh": "著數優惠 / 開倉情報",
            "suggested_keyword": "香港優惠 開倉",
        },
    ],
    "People & Society": [
        {
            "id": "Society:Vlog",
            "name": "Daily Lifestyle Vlogs",
            "label_zh": "香港生活日常 Vlog",
            "suggested_keyword": "香港生活 Vlog",
        },
        {
            "id": "Society:Interviews",
            "name": "Founder & Career Stories",
            "label_zh": "人物專訪 / 職場故事",
            "suggested_keyword": "香港人物 專訪",
        },
    ],
    "Pets & Animals": [
        {
            "id": "Pets:Food",
            "name": "Pet Food & Treats",
            "label_zh": "貓狗糧 / 天然寵物零食",
            "suggested_keyword": "貓糧推介 香港",
        },
        {
            "id": "Pets:Care",
            "name": "Pet Grooming & Cafes",
            "label_zh": "寵物美容 / 寵物友善好去處",
            "suggested_keyword": "香港寵物友善",
        },
    ],
    "Real Estate": [
        {
            "id": "RealEstate:NewFlat",
            "name": "New Developments & Inspections",
            "label_zh": "新盤開箱 / 驗樓實測",
            "suggested_keyword": "香港新盤 驗樓",
        },
        {
            "id": "RealEstate:Rent",
            "name": "Renting & District Guides",
            "label_zh": "租樓攻略 / 地區生活評測",
            "suggested_keyword": "香港租樓 攻略",
        },
    ],
    "Reference": [
        {
            "id": "Ref:Notion",
            "name": "Notion & Workspace Systems",
            "label_zh": "Notion / 筆記效率工具",
            "suggested_keyword": "Notion 教學 廣東話",
        },
        {
            "id": "Ref:Templates",
            "name": "Design & Content Tools",
            "label_zh": "剪片軟件 / 設計工具教學",
            "suggested_keyword": "剪片教學 廣東話",
        },
    ],
    "Science": [
        {
            "id": "Science:Eco",
            "name": "Eco & Zero-Waste Living",
            "label_zh": "環保產品 / 可持續生活",
            "suggested_keyword": "香港環保 生活",
        },
        {
            "id": "Science:Explainer",
            "name": "Science & Tech Explainers",
            "label_zh": "科普知識 / 成分實測",
            "suggested_keyword": "科學實測 廣東話",
        },
    ],
    "Coffee & Beverages": [
        {
            "id": "Coffee:Cafe",
            "name": "HK Specialty Cafes",
            "label_zh": "香港精品咖啡店探店",
            "suggested_keyword": "香港 Cafe 推介",
        },
        {
            "id": "Coffee:HomeBrew",
            "name": "Coffee Beans & Machines",
            "label_zh": "手沖咖啡豆 / 家用咖啡機",
            "suggested_keyword": "咖啡機 評測 香港",
        },
        {
            "id": "Coffee:Tea",
            "name": "Matcha & Hand-Shaken Tea",
            "label_zh": "抹茶 / 手搖茶飲 / 養生茶",
            "suggested_keyword": "香港抹茶 推介",
        },
    ],
    "Custom": [
        {
            "id": "Custom:Niche",
            "name": "Custom Niche Keyword",
            "label_zh": "自訂細分行業 / 利基市場",
            "suggested_keyword": "香港手作",
        },
    ],
}

for _cat in GOOGLE_TRENDS_CATEGORIES:
    _cat["subcategories"] = CATEGORY_SUBCATEGORIES.get(_cat["id"], [])

SECTOR_BENCHMARKS: dict[str, dict[str, Any]] = {cat["id"]: cat for cat in GOOGLE_TRENDS_CATEGORIES}
for _cat in GOOGLE_TRENDS_CATEGORIES:
    SECTOR_BENCHMARKS[_cat["name"]] = _cat
    for _sub in _cat.get("subcategories", []):
        _sub_bench = dict(_cat)
        _sub_bench["id"] = _sub["id"]
        _sub_bench["name"] = _sub["name"]
        _sub_bench["label_zh"] = f"{_cat['label_zh']} · {_sub['label_zh']}"
        _sub_bench["parent_id"] = _cat["id"]
        SECTOR_BENCHMARKS[_sub["id"]] = _sub_bench
        SECTOR_BENCHMARKS[_sub["label_zh"]] = _sub_bench

SUPPORTED_PLATFORMS: list[dict[str, Any]] = [
    {
        "id": "YouTube",
        "name": "YouTube",
        "label_zh": "YouTube 長短片",
        "data_mode": "live_scraped",
        "badge": "即時公開數據",
        "cpm_multiplier": 1.0,
        "ctr_multiplier": 1.0,
        "strength": "高意圖深度評測、香港搜尋長尾流量、轉化率最高",
        "recommended_for": "產品開箱、探店實測、高客單價或重視信任感轉化",
    },
    {
        "id": "Instagram",
        "name": "Instagram",
        "label_zh": "Instagram Reels / Post",
        "data_mode": "cross_platform_strategy",
        "badge": "跨平台策略分配",
        "cpm_multiplier": 0.92,
        "ctr_multiplier": 0.88,
        "strength": "視覺衝擊力強、香港年輕及白領受眾互動高",
        "recommended_for": "美容護膚、飲食打卡、時尚穿搭與品牌曝光",
    },
    {
        "id": "Threads",
        "name": "Threads",
        "label_zh": "Threads 脆友口碑",
        "data_mode": "cross_platform_strategy",
        "badge": "跨平台策略分配",
        "cpm_multiplier": 0.70,
        "ctr_multiplier": 1.08,
        "strength": "香港本地話題發酵極快、低成本測試口碑與留言互動",
        "recommended_for": "新店試水溫、限時優惠、本地生活討論",
    },
    {
        "id": "X",
        "name": "X",
        "label_zh": "X (Twitter) 即時話題",
        "data_mode": "cross_platform_strategy",
        "badge": "跨平台策略分配",
        "cpm_multiplier": 0.76,
        "ctr_multiplier": 1.04,
        "strength": "科技、財經、遊戲及國際趨勢 KOL 集中，轉發擴散快",
        "recommended_for": "科技產品發布、SaaS / AI 工具、投資理財與即時熱點",
    },
    {
        "id": "HK Media",
        "name": "HK Media",
        "label_zh": "香港媒體與新聞",
        "data_mode": "live_scraped",
        "badge": "即時公開數據",
        "cpm_multiplier": 0.85,
        "ctr_multiplier": 0.82,
        "strength": "公信力背書、Google 新聞曝光與品牌搜尋權重",
        "recommended_for": "新品發布、建立權威背書與搜尋引擎口碑",
    },
]

PLATFORM_BY_ID = {p["id"]: p for p in SUPPORTED_PLATFORMS}


def get_sector_benchmark(sector: str) -> dict[str, Any]:
    cleaned = (sector or "").strip()
    if cleaned in SECTOR_BENCHMARKS:
        return SECTOR_BENCHMARKS[cleaned]
    base_custom = dict(SECTOR_BENCHMARKS["Custom"])
    if cleaned and cleaned != "Custom":
        base_custom["id"] = cleaned
        base_custom["name"] = cleaned
        base_custom["label_zh"] = cleaned
    base_custom["is_custom"] = True
    return base_custom


def compute_payback_curve(
    *,
    spend_hkd: float,
    contribution_profit_hkd: float,
    days: int = 30,
) -> list[dict[str, Any]]:
    if days <= 0:
        return []
    daily_profit = contribution_profit_hkd / days
    curve: list[dict[str, Any]] = []
    for day in range(1, days + 1):
        cumulative = daily_profit * day
        curve.append(
            {
                "day": day,
                "label": f"Day {day}",
                "cumulative_profit_hkd": round(cumulative, 2),
                "spend_hkd": round(spend_hkd, 2),
                "net_position_hkd": round(cumulative - spend_hkd, 2),
            }
        )
    return curve


def compute_payback_scenario(
    *,
    label: str,
    impressions: int,
    ctr: float,
    cvr: float,
    value_per_conversion_hkd: float,
    spend_hkd: float,
    contribution_margin: float,
    campaign_window_days: int = 30,
) -> dict[str, Any]:
    base = compute_scenario_metrics(
        impressions=impressions,
        ctr=ctr,
        cvr=cvr,
        value_per_conversion_hkd=value_per_conversion_hkd,
        spend_hkd=spend_hkd,
        contribution_margin=contribution_margin,
    )
    contribution_profit = base["attributed_revenue_hkd"] * contribution_margin
    net_profit = contribution_profit - spend_hkd
    unit_profit = value_per_conversion_hkd * contribution_margin
    break_even_orders: int | None = None
    if spend_hkd > 0 and unit_profit > 0:
        break_even_orders = math.ceil(spend_hkd / unit_profit)

    effective_cpm = (
        round((spend_hkd / impressions) * 1000.0, 2) if impressions > 0 and spend_hkd > 0 else None
    )
    effective_cpc = (
        round(spend_hkd / base["expected_clicks"], 2)
        if base["expected_clicks"] > 0 and spend_hkd > 0
        else None
    )
    effective_cpa = (
        round(spend_hkd / base["expected_conversions"], 2)
        if base["expected_conversions"] > 0 and spend_hkd > 0
        else None
    )

    payback_days: int | None = None
    payback_weeks: float | None = None
    if spend_hkd > 0 and contribution_profit > 0:
        daily_profit = contribution_profit / campaign_window_days
        est_days = math.ceil(spend_hkd / daily_profit)
        if est_days <= 180:
            payback_days = est_days
            payback_weeks = round(est_days / 7.0, 1)

    return {
        "label": label,
        **base,
        "expected_views": impressions,
        "contribution_profit_hkd": round(contribution_profit, 2),
        "net_profit_hkd": round(net_profit, 2),
        "break_even_orders": break_even_orders,
        "effective_cpm_hkd": effective_cpm,
        "effective_cpc_hkd": effective_cpc,
        "effective_cpa_hkd": effective_cpa,
        "payback_days": payback_days,
        "payback_weeks": payback_weeks,
        "breaks_even_in_window": payback_days is not None and payback_days <= campaign_window_days,
    }


def build_platform_matrix(
    sector: str,
    goal: str,
    budget_hkd: int,
    selected_platforms: list[str] | None = None,
) -> list[dict[str, Any]]:
    bench = get_sector_benchmark(sector)
    active_ids = (
        [p for p in selected_platforms if p in PLATFORM_BY_ID]
        if selected_platforms
        else ["YouTube", "Instagram", "Threads", "X", "HK Media"]
    )
    if not active_ids:
        active_ids = ["YouTube", "Instagram", "HK Media"]

    matrix: list[dict[str, Any]] = []
    for pid in active_ids:
        meta = PLATFORM_BY_ID[pid]
        score = 80
        if bench["best_platform"] == pid:
            score += 12
        if (pid == "YouTube" and goal == "conversions") or (
            pid == "Instagram" and goal == "awareness"
        ):
            score += 6
        elif pid in {"Threads", "X"} and (goal == "store_visits" or budget_hkd <= 15000):
            score += 7
        elif pid == "HK Media" and goal == "awareness":
            score += 4

        matrix.append(
            {
                "platform": meta["name"],
                "label_zh": meta["label_zh"],
                "data_mode": meta["data_mode"],
                "badge": meta["badge"],
                "fit_score": min(98, score),
                "est_cpm_hkd": int(round(bench["cpm_hkd"] * meta["cpm_multiplier"])),
                "est_ctr_pct": round(bench["base_ctr"] * meta["ctr_multiplier"] * 100, 2),
                "strength": meta["strength"],
                "recommended_for": meta["recommended_for"],
            }
        )
    matrix.sort(key=lambda p: p["fit_score"], reverse=True)
    return matrix


def estimate_kol_quote_hkd(views: int | None, cpm_hkd: int) -> int:
    effective_views = max(8_000, views or 18_000)
    raw = (effective_views / 1000.0) * cpm_hkd
    rounded = int(round(raw / 500.0) * 500)
    return max(3_000, min(rounded, 80_000))


def _effective_kol_views(k: dict[str, Any]) -> int:
    """Resolve expected views, honoring verified Track B median_views when available."""
    raw = (
        k.get("median_views")
        if k.get("pricing_basis") == "verified_track_b" and k.get("median_views")
        else (k.get("observed_views") or k.get("median_views"))
    )
    return max(8_000, int(raw or 18_000))


def build_kol_money_breakdown(
    *,
    selected_kols: list[dict[str, Any]],
    base_ctr: float,
    base_cvr: float,
    aov: float,
    margin: float,
    ltv_multiplier: float = 1.0,
    active_platforms: list[str],
    default_format: str,
) -> list[dict[str, Any]]:
    total_spend = sum(max(0, int(k.get("quote_hkd") or 0)) for k in selected_kols)
    rows: list[dict[str, Any]] = []
    for k in selected_kols:
        quote_hkd = max(0, int(k.get("quote_hkd") or 0))
        views = _effective_kol_views(k)
        primary_platform = str(k.get("platform") or "YouTube")
        media_channels = [primary_platform]
        social_links = k.get("social_links")
        if isinstance(social_links, dict):
            plat_norm = {
                "youtube": "YouTube",
                "instagram": "Instagram",
                "threads": "Threads",
                "x": "X",
            }
            for sk, sv in social_links.items():
                if sv:
                    mapped = plat_norm.get(str(sk).lower())
                    if mapped and mapped not in media_channels and mapped in active_platforms:
                        media_channels.append(mapped)
        clicks = views * base_ctr
        orders = clicks * base_cvr
        revenue = orders * aov * ltv_multiplier
        gross_profit = revenue * margin
        net_profit = gross_profit - quote_hkd
        cpm = round((quote_hkd / views) * 1000.0, 2) if views > 0 and quote_hkd > 0 else None
        cpc = round(quote_hkd / clicks, 2) if clicks > 0 and quote_hkd > 0 else None
        roas = round(revenue / quote_hkd, 2) if quote_hkd > 0 else None
        roi_pct = round((net_profit / quote_hkd) * 100.0, 1) if quote_hkd > 0 else None
        spend_share_pct = round((quote_hkd / total_spend) * 100.0, 1) if total_spend > 0 else 0.0
        hk_share = float(k.get("hk_audience_share") or 0.80)
        ir = float(k.get("interaction_rate") or 0.045)
        ai_ins = k.get("ai_insight")
        rationale = ""
        if isinstance(ai_ins, dict) and ai_ins.get("brand_fit_notes"):
            rationale = str(ai_ins["brand_fit_notes"])
        elif k.get("rationale"):
            rationale = str(k["rationale"])
        else:
            rationale = (
                f"香港受眾約 {round(hk_share * 100)}%，互動率 {round(ir * 100, 1)}%，"
                f"每千次觀看成本約 HK${cpm or 0:.0f}，適合帶動精準點擊與轉化。"
            )
        rows.append(
            {
                "creator_name": str(k.get("creator_name") or "Unknown"),
                "platform": primary_platform,
                "active_media": media_channels[:3],
                "recommended_format": str(k.get("recommended_format") or default_format),
                "sample_url": str(k.get("sample_url") or ""),
                "pricing_basis": str(k.get("pricing_basis") or "market_estimate"),
                "quote_hkd": quote_hkd,
                "spend_share_pct": spend_share_pct,
                "expected_views": views,
                "cpm_hkd": cpm,
                "expected_clicks": round(clicks, 1),
                "cpc_hkd": cpc,
                "expected_orders": round(orders, 1),
                "expected_revenue_hkd": round(revenue, 2),
                "gross_profit_hkd": round(gross_profit, 2),
                "net_profit_hkd": round(net_profit, 2),
                "individual_roas": roas,
                "individual_roi_pct": roi_pct,
                "hk_audience_share": hk_share,
                "interaction_rate": ir,
                "rationale": rationale,
            }
        )
    return rows


def compute_unit_economics_diagnostics(
    *,
    budget_hkd: int,
    total_spend: float,
    base_scenario: dict[str, Any],
    aov: float,
    margin: float,
    ltv_multiplier: float = 1.0,
    kol_candidates: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    net_profit = float(base_scenario.get("net_profit_hkd") or 0.0)
    expected_orders = float(base_scenario.get("expected_conversions") or 0.0)
    contrib_profit = float(base_scenario.get("contribution_profit_hkd") or 0.0)

    single_order_contrib = (
        (contrib_profit / ltv_multiplier) if ltv_multiplier > 0 else contrib_profit
    )
    required_ltv: float | None = None
    if total_spend > 0 and single_order_contrib > 0:
        required_ltv = round(total_spend / single_order_contrib, 2)

    break_even_aov: float | None = None
    if total_spend > 0 and expected_orders > 0 and margin > 0 and ltv_multiplier > 0:
        break_even_aov = round(total_spend / (expected_orders * margin * ltv_multiplier), 0)

    candidates = kol_candidates or []
    within_budget_count = sum(1 for c in candidates if int(c.get("quote_hkd") or 0) <= budget_hkd)
    over_budget_count = max(0, len(candidates) - within_budget_count)
    micro_nano_under_budget_count = sum(
        1
        for c in candidates
        if int(c.get("quote_hkd") or 0) <= budget_hkd
        and str(c.get("creator_tier") or "") in ("nano", "micro")
    )

    if total_spend <= 0:
        status = "no_selection"
    elif total_spend > budget_hkd:
        status = "over_budget"
    elif net_profit < 0:
        status = "negative_margin"
    else:
        status = "profitable"

    return {
        "status": status,
        "net_profit_hkd": round(net_profit, 2),
        "break_even_orders": base_scenario.get("break_even_orders"),
        "expected_orders": round(expected_orders, 2),
        "required_ltv_multiplier": required_ltv,
        "break_even_aov_hkd": break_even_aov,
        "current_aov_hkd": round(aov, 2),
        "current_margin_pct": round(margin * 100.0, 1),
        "current_ltv_multiplier": round(ltv_multiplier, 2),
        "within_budget_count": within_budget_count,
        "over_budget_count": over_budget_count,
        "micro_nano_under_budget_count": micro_nano_under_budget_count,
    }


def _build_three_scenarios(
    *,
    impressions: int,
    base_ctr: float,
    base_cvr: float,
    value_per_conversion_hkd: float,
    spend_hkd: float,
    contribution_margin: float,
) -> dict[str, dict[str, Any]]:
    return {
        "conservative": compute_payback_scenario(
            label="保守底線 (Conservative)",
            impressions=impressions,
            ctr=base_ctr * 0.7,
            cvr=base_cvr * 0.75,
            value_per_conversion_hkd=value_per_conversion_hkd,
            spend_hkd=spend_hkd,
            contribution_margin=contribution_margin,
        ),
        "base": compute_payback_scenario(
            label="基準預測 (Base)",
            impressions=impressions,
            ctr=base_ctr,
            cvr=base_cvr,
            value_per_conversion_hkd=value_per_conversion_hkd,
            spend_hkd=spend_hkd,
            contribution_margin=contribution_margin,
        ),
        "optimistic": compute_payback_scenario(
            label="樂觀潛力 (Optimistic)",
            impressions=impressions,
            ctr=base_ctr * 1.35,
            cvr=base_cvr * 1.25,
            value_per_conversion_hkd=value_per_conversion_hkd,
            spend_hkd=spend_hkd,
            contribution_margin=contribution_margin,
        ),
    }


def simulate_custom_plan(
    *,
    selected_kols: list[dict[str, Any]],
    sector: str,
    budget_hkd: int,
    platforms: list[str] | None = None,
    ctr_override: float | None = None,
    cvr_override: float | None = None,
    aov_override: float | None = None,
    margin_override: float | None = None,
    ltv_multiplier: float = 1.0,
) -> dict[str, Any]:
    bench = get_sector_benchmark(sector)
    base_ctr = ctr_override if ctr_override is not None else float(bench["base_ctr"])
    base_cvr = cvr_override if cvr_override is not None else float(bench["base_cvr"])
    aov = aov_override if aov_override is not None else float(bench["avg_order_hkd"])
    margin = margin_override if margin_override is not None else float(bench["margin"])
    ltv = max(1.0, min(10.0, float(ltv_multiplier)))
    effective_aov = aov * ltv

    total_spend = sum(max(0, int(k.get("quote_hkd") or 0)) for k in selected_kols)
    total_impressions = sum(_effective_kol_views(k) for k in selected_kols)
    remaining = max(0, budget_hkd - total_spend)
    over_budget = max(0, total_spend - budget_hkd)
    utilization_pct = round((total_spend / budget_hkd) * 100.0, 1) if budget_hkd > 0 else 0.0

    scenarios = _build_three_scenarios(
        impressions=total_impressions,
        base_ctr=base_ctr,
        base_cvr=base_cvr,
        value_per_conversion_hkd=effective_aov,
        spend_hkd=float(total_spend),
        contribution_margin=margin,
    )

    payback_curve = compute_payback_curve(
        spend_hkd=float(total_spend),
        contribution_profit_hkd=float(scenarios["base"]["contribution_profit_hkd"]),
        days=30,
    )

    active_platforms = platforms or ["YouTube"]
    platform_breakdown: list[dict[str, Any]] = []
    if active_platforms and total_spend > 0:
        weights = [1.0 if p == "YouTube" else 0.65 for p in active_platforms]
        w_sum = sum(weights)
        for p, w in zip(active_platforms, weights, strict=True):
            meta = PLATFORM_BY_ID.get(p)
            share = round((w / w_sum) * 100.0, 1)
            platform_breakdown.append(
                {
                    "platform": p,
                    "label_zh": meta["label_zh"] if meta else p,
                    "data_mode": meta["data_mode"] if meta else "cross_platform_strategy",
                    "share_pct": share,
                    "allocated_hkd": int(round(total_spend * (w / w_sum))),
                }
            )

    kol_breakdown = build_kol_money_breakdown(
        selected_kols=selected_kols,
        base_ctr=base_ctr,
        base_cvr=base_cvr,
        aov=aov,
        margin=margin,
        ltv_multiplier=ltv,
        active_platforms=active_platforms,
        default_format=bench["formats"][0],
    )
    diagnostics = compute_unit_economics_diagnostics(
        budget_hkd=budget_hkd,
        total_spend=float(total_spend),
        base_scenario=scenarios["base"],
        aov=aov,
        margin=margin,
        ltv_multiplier=ltv,
    )

    return {
        "selected_count": len(selected_kols),
        "budget_hkd": budget_hkd,
        "total_spend_hkd": total_spend,
        "remaining_budget_hkd": remaining,
        "over_budget_hkd": over_budget,
        "utilization_pct": utilization_pct,
        "estimated_impressions": total_impressions,
        "assumptions": {
            "aov_hkd": round(aov, 2),
            "margin_pct": round(margin * 100.0, 1),
            "ctr_pct": round(base_ctr * 100.0, 2),
            "cvr_pct": round(base_cvr * 100.0, 2),
            "ltv_multiplier": round(ltv, 2),
        },
        "diagnostics": diagnostics,
        "scenarios": scenarios,
        "payback_curve": payback_curve,
        "platform_breakdown": platform_breakdown,
        "kol_breakdown": kol_breakdown,
    }


def _classify_creator_tier(views: int | None) -> str:
    if views is None:
        return "unknown"
    if views >= 500_000:
        return "macro"
    if views >= 100_000:
        return "mid"
    if views >= 10_000:
        return "micro"
    return "nano"


def compute_freshness(
    captured_at: datetime | None,
    now: datetime | None = None,
) -> dict[str, Any]:
    """Compute age in hours and fresh/aging/stale bucket from a capture timestamp."""
    if captured_at is None:
        return {
            "captured_at": None,
            "age_hours": None,
            "freshness_status": "stale",
        }
    ref_now = now or utcnow()
    if ref_now.tzinfo is None:
        ref_now = ref_now.replace(tzinfo=UTC)
    ts = captured_at if captured_at.tzinfo is not None else captured_at.replace(tzinfo=UTC)
    age_hours = max(0.0, round((ref_now - ts).total_seconds() / 3600.0, 2))
    if age_hours < 24.0:
        status = "fresh"
    elif age_hours <= 168.0:
        status = "aging"
    else:
        status = "stale"
    return {
        "captured_at": ts.isoformat(),
        "age_hours": age_hours,
        "freshness_status": status,
    }


_CHINESE_DIGITS = {
    "零": 0,
    "一": 1,
    "二": 2,
    "兩": 2,
    "两": 2,
    "三": 3,
    "四": 4,
    "五": 5,
    "六": 6,
    "七": 7,
    "八": 8,
    "九": 9,
}


def _parse_number_token(raw_num: str, unit: str = "") -> float | None:
    token = raw_num.strip().replace(",", "")
    if not token:
        return None
    val: float | None = None
    if re.fullmatch(r"\d+(?:\.\d+)?", token):
        val = float(token)
    elif token == "半":
        val = 0.5
    elif token in _CHINESE_DIGITS:
        val = float(_CHINESE_DIGITS[token])
    elif token == "十":
        val = 10.0
    elif len(token) == 2 and token[0] == "十" and token[1] in _CHINESE_DIGITS:
        val = float(10 + _CHINESE_DIGITS[token[1]])
    elif len(token) == 2 and token[0] in _CHINESE_DIGITS and token[1] == "十":
        val = float(_CHINESE_DIGITS[token[0]] * 10)
    elif (
        len(token) == 3
        and token[0] in _CHINESE_DIGITS
        and token[1] == "十"
        and token[2] in _CHINESE_DIGITS
    ):
        val = float(_CHINESE_DIGITS[token[0]] * 10 + _CHINESE_DIGITS[token[2]])
    elif len(token) == 2 and token[0] in _CHINESE_DIGITS and token[1] in _CHINESE_DIGITS:
        val = float(_CHINESE_DIGITS[token[0]] * 10 + _CHINESE_DIGITS[token[1]])
    if val is None:
        return None
    u = (unit or "").strip().lower()
    if u in ("萬", "万", "w"):
        val *= 10_000.0
    elif u in ("千", "k"):
        val *= 1_000.0
    return val


_SECTOR_KEYWORD_RULES: list[tuple[str, tuple[str, ...]]] = [
    (
        "Coffee & Beverages",
        (
            "咖啡",
            "cafe",
            "café",
            "抹茶",
            "matcha",
            "茶飲",
            "手搖",
            "coffee",
            "tea",
            "latte",
            "espresso",
        ),
    ),
    (
        "Dining",
        (
            "點心",
            "茶餐廳",
            "冰室",
            "火鍋",
            "打邊爐",
            "拉麵",
            "壽司",
            "omakase",
            "餐廳",
            "食肆",
            "美食",
            "甜品",
            "烘焙",
            "麵包",
            "飲食",
            "dim sum",
            "restaurant",
            "dining",
            "food",
            "bakery",
        ),
    ),
    (
        "Skincare",
        (
            "護膚",
            "精華",
            "保濕",
            "防曬",
            "面膜",
            "美妝",
            "化妝",
            "底妝",
            "美容儀",
            "skincare",
            "serum",
            "sunscreen",
            "beauty",
            "cosmetic",
            "makeup",
        ),
    ),
    (
        "Tech",
        (
            "耳機",
            "手機",
            "平板",
            "電腦",
            "相機",
            "數碼",
            "科技",
            "ai",
            "saas",
            "app",
            "gadget",
            "headphone",
            "smartphone",
            "laptop",
            "tech",
        ),
    ),
    (
        "Finance",
        (
            "信用卡",
            "回贈",
            "銀行",
            "證券",
            "理財",
            "投資",
            "保險",
            "按揭",
            "finance",
            "credit card",
            "invest",
            "bank",
            "broker",
        ),
    ),
    (
        "Fitness",
        ("健身", "運動", "瑜伽", "跑步", "protein", "fitness", "gym", "yoga", "workout"),
    ),
    (
        "Fashion",
        ("穿搭", "時裝", "服裝", "波鞋", "手袋", "銀包", "fashion", "apparel", "outfit", "sneaker"),
    ),
    (
        "Travel",
        ("旅遊", "酒店", "staycation", "機票", "自由行", "旅行", "travel", "hotel", "flight"),
    ),
    ("Pets & Animals", ("寵物", "貓", "狗", "毛孩", "貓糧", "狗糧", "pet", "cat", "dog")),
    ("Home & Garden", ("家居", "家電", "裝修", "傢俬", "租屋", "home", "furniture", "appliance")),
    (
        "Health",
        ("保健", "維他命", "益生菌", "健康", "醫療", "supplement", "vitamin", "wellness", "health"),
    ),
    (
        "Jobs & Education",
        (
            "進修",
            "補習",
            "課程",
            "英文",
            "日文",
            "教育",
            "course",
            "education",
            "tuition",
            "learning",
        ),
    ),
    ("Games", ("遊戲", "電競", "手遊", "ps5", "switch", "game", "gaming", "esports")),
    ("Real Estate", ("地產", "買樓", "租樓", "置業", "樓盤", "property", "real estate", "flat")),
]


def _infer_sector_from_text(text: str) -> tuple[str, bool]:
    lowered = text.lower()
    for sector_id, cues in _SECTOR_KEYWORD_RULES:
        for cue in cues:
            if cue in lowered:
                return sector_id, True
    return "Dining", False


def _as_positive_int(raw_v: Any) -> int | None:
    if (
        isinstance(raw_v, (int, float))
        and not isinstance(raw_v, bool)
        and math.isfinite(raw_v)
        and raw_v > 0
    ):
        return int(raw_v)
    return None


def compute_creator_aqs(
    video_history: list[dict[str, Any]] | None = None,
    observed_views: int | None = None,
    social_links: dict[str, Any] | None = None,
    contact_emails: list[str] | None = None,
    brand_safe: bool = True,
) -> dict[str, Any]:
    """Pure deterministic Authenticity & Consistency Score (AQS 0-100).

    Evaluates view consistency/volatility across captured videos, upload recency & cadence,
    cross-platform verifiability, and brand safety without fabricating any metrics.
    """
    videos = [v for v in (video_history or []) if isinstance(v, dict)]
    valid_views = [
        iv for v in videos if (iv := _as_positive_int(v.get("views"))) is not None
    ]
    if not valid_views and (obs_iv := _as_positive_int(observed_views)) is not None:
        valid_views = [obs_iv]

    factors: list[str] = []
    score = 0.0

    # 1. View Consistency & Volatility (up to 35 pts)
    volatility_label = "insufficient_data"
    if len(valid_views) >= 2:
        med = float(median(valid_views))
        mean_v = sum(valid_views) / len(valid_views)
        peak = float(max(valid_views))
        sd = pstdev(valid_views)
        cv = (sd / mean_v) if mean_v > 0 else 0.0
        peak_ratio = (peak / med) if med > 0 else 1.0

        if peak_ratio >= 5.0 or cv > 1.25:
            volatility_label = "viral_spike"
            score += 15.0
            factors.append(
                f"Single viral spike detected (peak {peak_ratio:.1f}x median "
                f"across {len(valid_views)} videos)"
            )
        elif peak_ratio >= 2.8 or cv > 0.75:
            volatility_label = "moderate"
            score += 25.0
            factors.append(
                f"Moderate view variance (CV {cv:.2f} across {len(valid_views)} videos)"
            )
        else:
            volatility_label = "steady"
            score += 35.0
            factors.append(
                f"Steady view consistency (CV {cv:.2f} across {len(valid_views)} videos)"
            )
    elif len(valid_views) == 1:
        volatility_label = "insufficient_data"
        score += 20.0
        factors.append("Limited video sample (1 video with public views)")
    else:
        volatility_label = "insufficient_data"
        score += 14.0
        factors.append("No public view history available")

    # 2. Upload Recency & Cadence (up to 25 pts)
    ages: list[float] = []
    for v in videos:
        age = parse_published_age_days(v.get("published_at"))
        if age is not None and math.isfinite(age) and age >= 0:
            ages.append(age)

    if ages:
        newest_age = min(ages)
        recent_90d = sum(1 for a in ages if a <= 90.0)
        if newest_age <= 30.0:
            cadence_pts = 20.0 + min(5.0, max(0, recent_90d - 1) * 1.5)
            score += cadence_pts
            factors.append(f"Active uploader (latest video {int(round(newest_age))}d ago)")
        elif newest_age <= 180.0:
            cadence_pts = 15.0 + min(4.0, max(0, recent_90d - 1) * 1.0)
            score += cadence_pts
            factors.append(f"Moderate recency (latest video {int(round(newest_age))}d ago)")
        else:
            score += 9.0
            factors.append(f"Infrequent uploads (latest video {int(round(newest_age))}d ago)")
    else:
        score += 12.0
        factors.append("Upload cadence unavailable from public feed")

    # 3. Cross-Platform Verifiability & Contactability (up to 25 pts)
    links = {
        str(k).lower(): str(v).strip()
        for k, v in (social_links or {}).items()
        if isinstance(v, str) and v.strip().startswith("http")
    }
    emails = [
        e.strip()
        for e in (contact_emails or [])
        if isinstance(e, str) and "@" in e and "." in e
    ]
    link_count = len(links)
    if link_count >= 3:
        score += 20.0
        factors.append(f"Verified across {link_count} public platforms")
    elif link_count == 2:
        score += 16.0
        factors.append("Verified across 2 public platforms")
    elif link_count == 1:
        score += 10.0
        factors.append("Single public channel linked")
    else:
        score += 4.0
        factors.append("No cross-platform social links found")

    if emails:
        score += 5.0
        factors.append("Public business email available")

    # 4. Brand Safety (up to 15 pts)
    if brand_safe:
        score += 15.0
        factors.append("No brand safety risk flags")
    else:
        score += 4.0
        factors.append("Brand safety review recommended")

    final_score = max(0, min(100, int(round(score))))
    if final_score >= 80:
        grade = "A"
    elif final_score >= 65:
        grade = "B"
    elif final_score >= 50:
        grade = "C"
    else:
        grade = "D"

    return {
        "aqs_score": final_score,
        "aqs_grade": grade,
        "aqs_factors": factors,
        "view_volatility": volatility_label,
    }


def generate_creator_tracking_codes(
    creator_name: str,
    *,
    brand_domain: str = "brand.hk",
) -> dict[str, str]:
    """Generate clean, deterministic UTM code, promo code, and tracking URL for a creator."""
    cleaned_ascii = re.sub(r"[^a-zA-Z0-9]+", "", creator_name or "").lower()
    if len(cleaned_ascii) >= 3:
        slug = cleaned_ascii[:16]
        promo_core = cleaned_ascii[:6].upper()
    else:
        digest = hashlib.sha256((creator_name or "creator").encode("utf-8")).hexdigest()[:6]
        slug = f"kol{digest}"
        promo_core = f"K{digest[:5].upper()}"

    utm_code = f"hl_{slug}"[:96]
    promo_code = f"HL-{promo_core}10"[:48]
    cleaned_dom = re.sub(r"^https?://", "", (brand_domain or "brand.hk").strip()).strip("/")
    domain = cleaned_dom or "brand.hk"
    tracking_url = (
        f"https://{domain}/?utm_source=harbourline&utm_medium=creator&utm_campaign={utm_code}"
    )[:512]
    return {
        "utm_code": utm_code,
        "promo_code": promo_code,
        "tracking_url": tracking_url,
    }


def _tokenize_topics(text: str, topics: list[str] | None = None) -> set[str]:
    tokens: set[str] = set()
    for t in topics or []:
        for part in re.findall(r"[a-z0-9]{2,}|[\u4e00-\u9fff]{2,}", str(t).lower()):
            tokens.add(part)
    for part in re.findall(r"[a-z0-9]{2,}|[\u4e00-\u9fff]{2,}", (text or "").lower()):
        if part not in {"the", "and", "for", "with", "hong", "kong", "video", "youtube"}:
            tokens.add(part)
    return tokens


def find_lookalike_creators(
    seed: dict[str, Any],
    candidates: list[dict[str, Any]],
    *,
    limit: int = 5,
) -> list[dict[str, Any]]:
    """Rank similar creators by tier proximity, view-band similarity, platform & topic overlap."""
    tier_order = {"nano": 0, "micro": 1, "mid": 2, "macro": 3}
    seed_key = canonical_creator_key(str(seed.get("creator_name") or ""))
    seed_views = seed.get("observed_views")
    seed_tier = str(seed.get("creator_tier") or _classify_creator_tier(seed_views)).lower()
    seed_platform = str(seed.get("platform") or "YouTube").lower()
    seed_socials = {
        str(k).lower()
        for k, v in (seed.get("social_links") or {}).items()
        if isinstance(v, str) and v.strip()
    }
    seed_socials.add(seed_platform)
    seed_tokens = _tokenize_topics(
        str(seed.get("sample_title") or ""),
        seed.get("topics") if isinstance(seed.get("topics"), list) else None,
    )

    scored: list[dict[str, Any]] = []
    seen_keys: set[str] = {seed_key} if seed_key else set()

    for cand in candidates:
        cname = str(cand.get("creator_name") or "").strip()
        ckey = canonical_creator_key(cname)
        if not ckey or ckey in seen_keys:
            continue
        seen_keys.add(ckey)

        c_views = cand.get("observed_views")
        c_tier = str(cand.get("creator_tier") or _classify_creator_tier(c_views)).lower()
        c_platform = str(cand.get("platform") or "YouTube").lower()
        c_socials = {
            str(k).lower()
            for k, v in (cand.get("social_links") or {}).items()
            if isinstance(v, str) and v.strip()
        }
        c_socials.add(c_platform)

        ai_ins = cand.get("ai_insight") if isinstance(cand.get("ai_insight"), dict) else {}
        c_topics = cand.get("topics") if isinstance(cand.get("topics"), list) else (
            ai_ins.get("topics") if isinstance(ai_ins.get("topics"), list) else []
        )
        c_tokens = _tokenize_topics(str(cand.get("sample_title") or ""), c_topics)

        reasons: list[str] = []

        # 1. Tier proximity (0-30)
        if seed_tier in tier_order and c_tier in tier_order:
            tier_dist = abs(tier_order[seed_tier] - tier_order[c_tier])
            if tier_dist == 0:
                tier_pts = 30.0
                reasons.append(f"Same {c_tier} tier")
            elif tier_dist == 1:
                tier_pts = 18.0
                reasons.append(f"Adjacent {c_tier} tier")
            else:
                tier_pts = 6.0
        else:
            tier_pts = 6.0

        # 2. View-band similarity (0-30)
        if (
            isinstance(seed_views, int)
            and seed_views > 0
            and isinstance(c_views, int)
            and c_views > 0
        ):
            log_diff = abs(math.log10(seed_views) - math.log10(c_views))
            view_pts = max(0.0, round(30.0 * max(0.0, 1.0 - (log_diff / 1.5)), 1))
            if view_pts >= 18.0:
                reasons.append(f"similar ~{c_views:,} views")
        else:
            view_pts = 12.0

        # 3. Platform overlap (0-20)
        overlap_plats = sorted(seed_socials & c_socials)
        plat_pts = 0.0
        if c_platform == seed_platform:
            plat_pts += 12.0
        if overlap_plats:
            plat_pts += min(8.0, len(overlap_plats) * 4.0)
            reasons.append("shared " + "/".join(p.title() for p in overlap_plats[:2]))

        # 4. Topic / title overlap (0-20)
        topic_pts = 0.0
        if seed_tokens and c_tokens:
            shared = seed_tokens & c_tokens
            union = seed_tokens | c_tokens
            if shared:
                jaccard = len(shared) / max(1, len(union))
                topic_pts = min(20.0, round(8.0 + jaccard * 24.0, 1))
                reasons.append("topic overlap")

        total_sim = max(10, min(99, int(round(tier_pts + view_pts + plat_pts + topic_pts))))
        fallback_reason = f"{c_tier.title()} creator on {cand.get('platform') or 'YouTube'}"
        reason_str = " · ".join(reasons[:3]) if reasons else fallback_reason

        scored.append(
            {
                "creator_name": cname,
                "platform": cand.get("platform") or "YouTube",
                "creator_tier": c_tier,
                "observed_views": c_views if isinstance(c_views, int) else None,
                "quote_hkd": int(cand.get("quote_hkd") or 0),
                "sample_title": str(cand.get("sample_title") or ""),
                "sample_url": str(cand.get("sample_url") or ""),
                "social_links": dict(cand.get("social_links") or {}),
                "contact_emails": list(cand.get("contact_emails") or []),
                "aqs_score": cand.get("aqs_score"),
                "aqs_grade": cand.get("aqs_grade"),
                "similarity_score": total_sim,
                "similarity_reason": reason_str,
            }
        )

    scored.sort(
        key=lambda x: (x["similarity_score"], x["observed_views"] or 0),
        reverse=True,
    )
    return scored[: max(1, min(limit, 10))]


def _polish_brief_with_llm(brief_text: str) -> dict[str, Any] | None:
    """Optional LLM polish when an API key is configured; never overrides numeric constraints."""
    api_key = settings.llm_api_key.strip()
    if not api_key:
        return None
    from app.ai.analyzer import OPENROUTER_BASE_URL, resolve_llm_config

    cfg = resolve_llm_config()
    if not cfg.get("configured"):
        return None

    prompt = (
        "Extract structured HK creator campaign brief fields from this text. "
        "Return ONLY valid JSON with optional keys: "
        "keyword (a crisp 2-5 word YouTube search phrase under 45 chars representing "
        "the core product or topic, e.g. '深水埗點心' or 'HK hydrating serum', "
        "never a full sentence), "
        "sector (one of Dining, Skincare, Tech, Fashion, Fitness, Travel, Finance, "
        "Coffee & Beverages, Health, Home & Garden, Pets & Animals, Jobs & Education, Custom), "
        "target_audience (concise 2-5 word consumer label under 40 chars e.g. 'HK Dim Sum Lovers', "
        "never mention platforms like YouTube/IG, creator tiers, or time windows), "
        "content_format (deliverable style ONLY like Short Reels or Unboxing Video, "
        "never platform names like YouTube/IG). "
        "Do NOT invent budgets or quotes.\n\n"
        f"Brief: {brief_text[:2500]}"
    )
    try:
        if cfg["provider"] == "gemini":
            url = (
                "https://generativelanguage.googleapis.com/v1beta/models/"
                f"{cfg['model']}:generateContent"
            )
            with httpx.Client(timeout=4.0) as client:
                resp = client.post(
                    url,
                    headers={"x-goog-api-key": api_key, "Content-Type": "application/json"},
                    json={"contents": [{"parts": [{"text": prompt}]}]},
                )
            if resp.status_code != 200:
                return None
            raw = resp.json()["candidates"][0]["content"]["parts"][0]["text"]
        else:
            base_url = OPENROUTER_BASE_URL if cfg["provider"] == "openrouter" else cfg["base_url"]
            with httpx.Client(timeout=4.0) as client:
                resp = client.post(
                    f"{base_url.rstrip('/')}/chat/completions",
                    headers={
                        "Authorization": f"Bearer {api_key}",
                        "Content-Type": "application/json",
                    },
                    json={
                        "model": cfg["model"],
                        "messages": [{"role": "user", "content": prompt}],
                        "temperature": 0.1,
                    },
                )
            if resp.status_code != 200:
                return None
            raw = resp.json()["choices"][0]["message"]["content"]
        cleaned = raw.strip()
        if not cleaned.startswith("{"):
            s, e = cleaned.find("{"), cleaned.rfind("}")
            if s != -1 and e > s:
                cleaned = cleaned[s : e + 1]
        parsed = json.loads(cleaned)
        return parsed if isinstance(parsed, dict) else None
    except Exception:
        return None


_LABEL_LINE_RE = re.compile(
    r"^\s*(?:[-*•>]\s*|\d+[.)]\s*)?(?:[*_`#]+\s*)*"
    r"(?:product(?:\s+name)?|campaign(?:\s+name|\s+title)?|brand(?:\s+name)?|"
    r"topic|keyword|sku|offer|item|"
    r"產品(?:名稱)?|推廣(?:產品|主題|項目)?|品牌(?:名稱)?|主題|關鍵字|貨品|項目)"
    r"\s*(?:[*_`]+\s*)*[:：]\s*(.+)$",
    flags=re.IGNORECASE,
)

_QUOTED_PHRASE_RE = re.compile(
    r"(?:「([^」]{2,48})」|『([^』]{2,48})』|《([^》]{2,48})》|“([^”]{2,48})”|\"([^\"]{2,48})\")"
)

_BOILERPLATE_TOKENS = {
    "budget",
    "spend",
    "price",
    "aov",
    "kpi",
    "kpis",
    "roas",
    "roi",
    "ctr",
    "cvr",
    "cpm",
    "cpc",
    "cpa",
    "objective",
    "objectives",
    "goal",
    "goals",
    "target",
    "audience",
    "deliverables",
    "deliverable",
    "timeline",
    "schedule",
    "phase",
    "strategy",
    "overview",
    "summary",
    "notes",
    "requirements",
    "constraints",
    "preferences",
    "platform",
    "platforms",
    "creator",
    "creators",
    "influencer",
    "influencers",
    "kol",
    "kols",
    "campaign",
    "plan",
    "brief",
    "marketing",
    "test",
    "testing",
    "hong",
    "kong",
    "hk",
    "hkd",
    "youtube",
    "instagram",
    "threads",
    "twitter",
    "media",
    "micro",
    "nano",
    "mid",
    "macro",
    "month",
    "months",
    "days",
    "week",
    "weeks",
    "year",
    "want",
    "need",
    "looking",
    "must",
    "should",
    "prefer",
    "ideally",
    "please",
    "help",
    "find",
    "recommend",
    "promote",
    "launch",
    "sell",
    "selling",
    "with",
    "from",
    "that",
    "this",
    "they",
    "their",
    "have",
    "will",
    "into",
    "about",
    "under",
    "over",
    "around",
    "within",
}


_MD_CODE_RE = re.compile(r"```[\s\S]*?```")
_MD_LINK_RE = re.compile(r"\[([^\]]+)\]\([^)]+\)")
_URL_RE = re.compile(r"https?://\S+")
_MD_HEADING_RE = re.compile(r"(?m)^\s*#{1,6}\s*")
_MD_LIST_RE = re.compile(r"(?m)^\s*(?:[-*•>]+|\d+[.)])\s+")
_MD_EMPH_RE = re.compile(r"[*_`~]+")
_CURRENCY_RE = re.compile(
    r"(?:hk\$|hkd|\$)\s*([0-9,]+(?:\.[0-9]+)?)\s*(萬|万|w|千|k)?",
    flags=re.IGNORECASE,
)
_BUDGET_PREFIX_RE = re.compile(
    r"(?:預算|廣告費|投放|資金|上限|budget|spend|cap)\s*(?:約|大概|為|of|is|:)?\s*$",
    flags=re.IGNORECASE,
)
_NON_ALNUM_CJK_RE = re.compile(r"[^A-Za-z0-9\u4e00-\u9fff\s-]")
_WS_RE = re.compile(r"\s+")
_DIGITS_ONLY_RE = re.compile(r"\d+")
_HAS_ALNUM_CJK_RE = re.compile(r"[A-Za-z0-9\u4e00-\u9fff]")
_HAS_CJK_RE = re.compile(r"[\u4e00-\u9fff]")

_PRICE_RE = re.compile(
    r"(?:賣|售價|定價|客單價|單價|每[件盒個份套支瓶]|"
    r"priced?(?:\s+at)?|selling(?:\s+(?:for|at))?|price|aov)"
    r"\s*(?:為|is|:)?\s*(?:hk\$|hkd|\$|港幣|港元)?\s*"
    r"([0-9,]+(?:\.[0-9]+)?|[一二兩两三四五六七八九十]+)"
    r"\s*(萬|万|w|千|k)?\s*(?:蚊|港元|港幣|hkd)?",
    flags=re.IGNORECASE,
)
_CN_HALF_BUDGET_RE = re.compile(
    r"(?:預算|廣告費|投放|資金|budget|spend)\s*(?:約|大概|為|is|:)?\s*"
    r"(?:hk\$|hkd|\$)?\s*([一二兩两三四五六七八九])萬([一二三四五六七八九半])",
    flags=re.IGNORECASE,
)
_BUDGET_RES = (
    re.compile(
        r"(?:預算|廣告費|投放|資金|上限|budget|spend|cap)\s*(?:約|大概|為|of|is|:)?\s*"
        r"(?:hk\$|hkd|\$|港幣|港元)?\s*"
        r"([0-9,]+(?:\.[0-9]+)?|[一二兩两三四五六七八九十半]+)"
        r"\s*(萬|万|w|千|k)?\s*(?:蚊|港元|港幣|hkd)?",
        flags=re.IGNORECASE,
    ),
    re.compile(
        r"(?:hk\$|hkd|\$)\s*([0-9,]+(?:\.[0-9]+)?)\s*(萬|万|w|千|k)?",
        flags=re.IGNORECASE,
    ),
    re.compile(
        r"([0-9]+(?:\.[0-9]+)?)\s*(萬|万|w)\s*(?:蚊|港元|港幣|hkd)?",
        flags=re.IGNORECASE,
    ),
    re.compile(r"(?<![a-z0-9])([0-9]+(?:\.[0-9]+)?)\s*(k)(?![a-z0-9])", flags=re.IGNORECASE),
)
_PLATFORM_RES: tuple[tuple[str, re.Pattern[str]], ...] = (
    ("YouTube", re.compile(r"(?:youtube|(?<![a-z0-9])yt(?![a-z0-9])|油管)", flags=re.IGNORECASE)),
    (
        "Instagram",
        re.compile(r"(?:instagram|(?<![a-z0-9])ig(?![a-z0-9])|ig\s*reels?)", flags=re.IGNORECASE),
    ),
    ("Threads", re.compile(r"(?:threads|脆)", flags=re.IGNORECASE)),
    (
        "X",
        re.compile(
            r"(?:(?<![a-z0-9])x(?![a-z0-9])|(?<![a-z0-9])twitter(?![a-z0-9]))",
            flags=re.IGNORECASE,
        ),
    ),
    (
        "HK Media",
        re.compile(r"(?:hk\s*media|香港媒體|新聞媒體|傳媒|editorial|press)", flags=re.IGNORECASE),
    ),
)
_HK_MARKET_RE = re.compile(
    r"(?:香港|港島|九龍|新界|深水埗|旺角|銅鑼灣|中環|尖沙咀|荃灣|沙田|元朗|觀塘|太古|灣仔|"
    r"(?<![a-z0-9])hk(?![a-z0-9])|hong\s*kong|kowloon|sham\s*shui\s*po|"
    r"mong\s*kok|causeway\s*bay|(?<![a-z0-9])tst(?![a-z0-9]))",
    flags=re.IGNORECASE,
)
_RECENCY_RES: tuple[tuple[str, re.Pattern[str]], ...] = (
    (
        "30d",
        re.compile(
            r"(?:近\s*30\s*[日天]|30\s*days?|(?<![a-z0-9])30d(?![a-z0-9])|近一個月|近1個月|"
            r"past\s+30\s+days?|last\s+month|this\s+month)",
            flags=re.IGNORECASE,
        ),
    ),
    (
        "6m",
        re.compile(
            r"(?:近半年|半年|近\s*6\s*個月|6\s*個月|六個月|(?<![a-z0-9])6m(?![a-z0-9])|"
            r"last\s+6\s+months?|past\s+6\s+months?|half\s+year)",
            flags=re.IGNORECASE,
        ),
    ),
    (
        "12m",
        re.compile(
            r"(?:近一年|近\s*1\s*年|一年|12\s*個月|(?<![a-z0-9])12m(?![a-z0-9])|"
            r"last\s+year|past\s+12\s+months?|past\s+year)",
            flags=re.IGNORECASE,
        ),
    ),
    ("any", re.compile(r"(?:不限時間|所有時間|all\s*time|any\s*time)", flags=re.IGNORECASE)),
)
_TIER_RES: tuple[tuple[str, re.Pattern[str]], ...] = (
    (
        "nano",
        re.compile(
            r"(?:納米網紅|納米|(?<![a-z0-9])nano(?![a-z0-9])|素人|(?<![a-z0-9])koc(?![a-z0-9]))",
            flags=re.IGNORECASE,
        ),
    ),
    (
        "micro",
        re.compile(
            r"(?:微網紅|微型網紅|微型kol|小網紅|細kol|小kol|"
            r"(?<![a-z0-9])micro(?:\s+creators?|\s+kols?|\s+influencers?)?(?![a-z0-9]))",
            flags=re.IGNORECASE,
        ),
    ),
    (
        "mid",
        re.compile(
            r"(?:中型網紅|腰部kol|腰部|"
            r"(?<![a-z0-9])mid(?:-tier)?(?:\s+creators?|\s+kols?)?(?![a-z0-9]))",
            flags=re.IGNORECASE,
        ),
    ),
    (
        "macro",
        re.compile(
            r"(?:大型網紅|頭部kol|頭部|頂流|明星|"
            r"(?<![a-z0-9])macro(?:\s+creators?|\s+kols?)?(?![a-z0-9]))",
            flags=re.IGNORECASE,
        ),
    ),
)
_GOAL_AWARENESS_RE = re.compile(r"(?:曝光|知名度|打響|awareness|reach)")
_GOAL_VISITS_RE = re.compile(r"(?:到店|門市|堂食|人流|footfall|store\s*visits?)")
_GOAL_LAUNCH_RE = re.compile(r"(?:新品|新推出|發佈|launch)")
_GOAL_CONVERSIONS_RE = re.compile(r"(?:賣|銷量|轉化|下單|購買|sales|conversions?|orders?|roi)")
_FORMAT_RES: tuple[tuple[str, re.Pattern[str]], ...] = (
    (
        "Short-form Reels / Shorts (45–60s)",
        re.compile(r"(?:reels?|shorts?|短片|short\s*video)", flags=re.IGNORECASE),
    ),
    (
        "Hands-On Unboxing & Review (8–12 min)",
        re.compile(r"(?:開箱|unboxing)", flags=re.IGNORECASE),
    ),
    ("Neighbourhood Vlog & Taste Test", re.compile(r"(?:探店|試食|vlog)", flags=re.IGNORECASE)),
    (
        "Dedicated Deep Review & Comparison",
        re.compile(r"(?:評測|實測|deep\s*review|comparison)", flags=re.IGNORECASE),
    ),
    (
        "Live Stream Shopping & Q&A",
        re.compile(r"(?:直播|livestream|live\s*stream)", flags=re.IGNORECASE),
    ),
)
_AUDIENCE_RES: tuple[tuple[str, re.Pattern[str]], ...] = (
    (
        "HK Office Professionals 24–40",
        re.compile(r"(?:上班族|白領|ol|professionals?|office\s*workers?)", flags=re.IGNORECASE),
    ),
    (
        "HK Gen Z & Students 18–26",
        re.compile(r"(?:學生|大學生|年輕人|gen\s*z|students?)", flags=re.IGNORECASE),
    ),
    (
        "HK Parents & Families 28–45",
        re.compile(r"(?:親子|媽媽|家長|家庭|parents?|famil(?:y|ies))", flags=re.IGNORECASE),
    ),
    ("HK Local Foodies 20–45", re.compile(r"(?:食貨|為食|foodie)", flags=re.IGNORECASE)),
)
_FILLER_RES = (
    re.compile(
        r"(?:一定要|必須要|必須|最好有|最好係|最好|希望|想要|想搵|幫我搵|幫我找|"
        r"我想推廣|推廣|宣傳|廣告|目標|受眾|交付|策略|時間表|備註|計劃|簡報)",
        flags=re.IGNORECASE,
    ),
    re.compile(
        r"(?:香港|本地|本地市場|hong\s*kong|(?<![a-z0-9])hk(?![a-z0-9]))",
        flags=re.IGNORECASE,
    ),
    re.compile(r"(?:同埋|以及|加上|還有|仲有|同|和|及|與)", flags=re.IGNORECASE),
    re.compile(
        r"(?:must\s+(?:be|have|use)|ideally|prefer(?:ably)?|looking\s+for|"
        r"want\s+to\s+promote|promote|campaign\s+for|in\s+hk|with|and|from|"
        r"the|for|last|past|creators?|influencers?|kols?)",
        flags=re.IGNORECASE,
    ),
    re.compile(
        r"(?:\b(?:in|on|at|to|of|a|an|is|are|be|we|our|my|you|your|this|that)\b|"
        r"(?<![\u4e00-\u9fff])要(?![\u4e00-\u9fff]))",
        flags=re.IGNORECASE,
    ),
)
_CLAUSE_SPLIT_RE = re.compile(r"[.!?\n;。！？；,，、:：/\\|()（）\[\]{}·•+&~]+")


def _strip_markdown(raw: str) -> str:
    s = _MD_CODE_RE.sub(" ", raw)
    s = _MD_LINK_RE.sub(r"\1", s)
    s = _URL_RE.sub(" ", s)
    s = _MD_HEADING_RE.sub("", s)
    s = _MD_LIST_RE.sub("", s)
    return _MD_EMPH_RE.sub(" ", s)


def _sanitize_search_keyword(raw: str, fallback: str) -> str:
    """Produce a crisp 2-5 word YouTube search keyword (1 <= len <= 45), never punctuation-only."""
    s = _strip_markdown(raw or "")
    s = _CURRENCY_RE.sub(" ", s)
    s = _NON_ALNUM_CJK_RE.sub(" ", s)
    s = _WS_RE.sub(" ", s).strip(" -")

    # Drop leading/trailing boilerplate ASCII words while preserving CJK product phrases
    tokens = [t for t in s.split(" ") if t]
    filtered: list[str] = []
    for tok in tokens:
        low = tok.lower()
        if low in _BOILERPLATE_TOKENS or _DIGITS_ONLY_RE.fullmatch(tok):
            continue
        filtered.append(tok)

    candidate_tokens = (
        filtered if filtered else [t for t in tokens if not _DIGITS_ONLY_RE.fullmatch(t)]
    )
    # Cap at 5 space-separated tokens
    candidate = " ".join(candidate_tokens[:5]).strip(" -")

    # Trim to <= 45 chars cleanly on word boundary if space-delimited
    if len(candidate) > 45:
        if " " in candidate:
            parts: list[str] = []
            for tok in candidate.split(" "):
                joined = " ".join([*parts, tok])
                if len(joined) > 45:
                    break
                parts.append(tok)
            candidate = " ".join(parts).strip(" -") or candidate[:45].strip(" -")
        else:
            candidate = candidate[:45].strip(" -")

    if len(candidate) < 2 or not _HAS_ALNUM_CJK_RE.search(candidate):
        fb = _NON_ALNUM_CJK_RE.sub(" ", fallback or "香港 KOL")
        fb = _WS_RE.sub(" ", fb).strip(" -")[:45].strip(" -")
        return fb if len(fb) >= 2 else "香港 KOL"
    return candidate


def _extract_explicit_keyword(raw_brief: str) -> str | None:
    """Extract crisp product/topic phrase from labeled lines or quoted spans."""
    # 1. Explicit Product / Campaign / Brand / 產品 / 推廣 labels
    for line in raw_brief.splitlines():
        m = _LABEL_LINE_RE.match(line.strip())
        if not m:
            continue
        val = m.group(1).strip()
        # Strip trailing parentheticals or second clauses after dash/pipe
        val = re.split(r"\s*[|｜—–]\s*|\s+-\s+", val)[0].strip()
        val = re.sub(r"\([^)]*\)|（[^）]*）", " ", val).strip()
        cleaned = _sanitize_search_keyword(val, "")
        if cleaned and cleaned != "香港 KOL" and len(cleaned) >= 2:
            return cleaned

    # 2. Quoted phrases e.g. 「深水埗點心」 or "Hydrating Serum"
    for m in _QUOTED_PHRASE_RE.finditer(raw_brief):
        phrase = next((g for g in m.groups() if g), "").strip()
        if not phrase:
            continue
        cleaned = _sanitize_search_keyword(phrase, "")
        if cleaned and cleaned != "香港 KOL" and len(cleaned) >= 2:
            return cleaned

    return None


def parse_natural_language_brief(
    brief_text: str,
    *,
    language_hint: str | None = None,
    use_llm_polish: bool = True,
) -> dict[str, Any]:
    """Parse Cantonese/English 1-sentence or multi-paragraph brief into validated inputs."""
    raw_input = (brief_text or "")[:8000]
    explicit_kw = _extract_explicit_keyword(raw_input)
    cleaned_md = _strip_markdown(raw_input)
    text = _WS_RE.sub(" ", cleaned_md).strip()
    if not text:
        text = _WS_RE.sub(" ", raw_input).strip()
    has_cjk = bool(_HAS_CJK_RE.search(text))
    if language_hint in ("Cantonese", "English"):
        language = language_hint
    elif has_cjk or "cantonese" in text.lower() or "廣東話" in text or "粵語" in text:
        language = "Cantonese"
    else:
        language = "English"

    lowered = text.lower()
    field_sources: dict[str, str] = {}
    defaults_applied: list[str] = []
    spans_to_strip: list[tuple[int, int]] = []

    # 1. Product price extraction before budget so "$180" in "賣$180" is never treated as budget
    product_price_hkd: int | None = None
    m_price = _PRICE_RE.search(text)
    if m_price:
        num = _parse_number_token(m_price.group(1), m_price.group(2) or "")
        if num and 1 <= num <= 500_000:
            product_price_hkd = int(round(num))
            field_sources["product_price_hkd"] = "parsed_mandatory"
            spans_to_strip.append(m_price.span())

    # 2. Budget extraction (supports "預算2萬", "一萬五", "budget HK$25,000", "20k")
    budget_hkd: int | None = None
    m_cn_half = _CN_HALF_BUDGET_RE.search(text)
    if m_cn_half:
        base_w = _CHINESE_DIGITS[m_cn_half.group(1)] * 10_000
        tail_key = m_cn_half.group(2)
        tail_d = 5_000 if tail_key == "半" else _CHINESE_DIGITS[tail_key] * 1_000
        budget_hkd = max(3000, base_w + tail_d)
        field_sources["budget_hkd"] = "parsed_mandatory"
        spans_to_strip.append(m_cn_half.span())
    else:
        for pat in _BUDGET_RES:
            for m in pat.finditer(text):
                s_idx, e_idx = m.span()
                if any(s_idx < pe and e_idx > ps for ps, pe in spans_to_strip):
                    continue
                num = _parse_number_token(m.group(1), m.group(2) or "")
                if num and num >= 3000:
                    budget_hkd = max(3000, min(10_000_000, int(round(num))))
                    field_sources["budget_hkd"] = "parsed_mandatory"
                    spans_to_strip.append(m.span())
                    break
            if budget_hkd is not None:
                break

    if product_price_hkd is None:
        for m in _CURRENCY_RE.finditer(text):
            s_idx, e_idx = m.span()
            if any(s_idx < pe and e_idx > ps for ps, pe in spans_to_strip):
                continue
            unit = (m.group(2) or "").strip()
            if unit:
                continue
            prefix = text[max(0, s_idx - 24) : s_idx]
            if _BUDGET_PREFIX_RE.search(prefix):
                continue
            num = _parse_number_token(m.group(1), "")
            if num is not None and 1 <= num < 3000:
                product_price_hkd = int(round(num))
                field_sources["product_price_hkd"] = "parsed_mandatory"
                spans_to_strip.append(m.span())
                break

    # 3. Required platforms (ASCII boundaries handle CJK-adjacent tokens like "同IG")
    platforms: list[str] = []
    for plat_name, pat in _PLATFORM_RES:
        matched_any = False
        for m in pat.finditer(text):
            matched_any = True
            spans_to_strip.append(m.span())
        if matched_any:
            platforms.append(plat_name)
    if platforms:
        field_sources["platforms"] = "parsed_mandatory"
    else:
        platforms = ["YouTube", "Instagram", "HK Media"]
        field_sources["platforms"] = "default"
        defaults_applied.append("platforms")

    # 4. Market detection
    market = "Hong Kong"
    if _HK_MARKET_RE.search(text):
        field_sources["market"] = "parsed_mandatory"
    else:
        field_sources["market"] = "default"
        defaults_applied.append("market")

    # 5. Preferences: recency_window
    recency_window = "12m"
    recency_matched = False
    for rw_val, pat in _RECENCY_RES:
        m = pat.search(text)
        if m:
            recency_window = rw_val
            recency_matched = True
            spans_to_strip.append(m.span())
            break
    if recency_matched:
        field_sources["recency_window"] = "parsed_preference"
    else:
        field_sources["recency_window"] = "default"
        defaults_applied.append("recency_window")

    # 6. Preferences: creator_tier
    creator_tier = "any"
    tier_matched = False
    for t_val, pat in _TIER_RES:
        m = pat.search(text)
        if m:
            creator_tier = t_val
            tier_matched = True
            spans_to_strip.append(m.span())
            break
    if tier_matched:
        field_sources["creator_tier"] = "parsed_preference"
    else:
        field_sources["creator_tier"] = "default"
        defaults_applied.append("creator_tier")

    # 7. Sector & Goal & Format & Audience
    sector, sector_matched = _infer_sector_from_text(text)
    bench = get_sector_benchmark(sector)
    field_sources["sector"] = "parsed" if sector_matched else "default"
    if not sector_matched:
        defaults_applied.append("sector")

    if budget_hkd is None:
        budget_hkd = 20_000
        field_sources["budget_hkd"] = "default"
        defaults_applied.append("budget_hkd")
    if product_price_hkd is None:
        product_price_hkd = int(round(float(bench["avg_order_hkd"])))
        field_sources["product_price_hkd"] = "default"
        defaults_applied.append("product_price_hkd")

    goal = "conversions"
    goal_matched = False
    if _GOAL_AWARENESS_RE.search(lowered):
        goal = "awareness"
        goal_matched = True
    elif _GOAL_VISITS_RE.search(lowered):
        goal = "store_visits"
        goal_matched = True
    elif _GOAL_LAUNCH_RE.search(lowered):
        goal = "product_launch"
        goal_matched = True
    elif _GOAL_CONVERSIONS_RE.search(lowered):
        goal = "conversions"
        goal_matched = True
    field_sources["goal"] = "parsed_preference" if goal_matched else "default"
    if not goal_matched:
        defaults_applied.append("goal")

    content_format = str(bench["formats"][0])
    format_matched = False
    for fmt_val, pat in _FORMAT_RES:
        for m in pat.finditer(text):
            if not format_matched:
                content_format = fmt_val
                format_matched = True
            spans_to_strip.append(m.span())
    field_sources["content_format"] = "parsed_preference" if format_matched else "default"
    if not format_matched:
        defaults_applied.append("content_format")

    target_audience = (
        "香港本地消費者 (18–45歲)" if language == "Cantonese" else "Hong Kong Local Consumers 18–45"
    )
    audience_matched = False
    for aud_val, pat in _AUDIENCE_RES:
        m = pat.search(text)
        if m:
            target_audience = aud_val
            audience_matched = True
            spans_to_strip.append(m.span())
            break
    field_sources["target_audience"] = "parsed_preference" if audience_matched else "default"
    if not audience_matched:
        defaults_applied.append("target_audience")

    # 8. Extract clean 2-5 word search keyword (1 <= len <= 45)
    sub_list = bench.get("subcategories") or []
    fallback_kw = sub_list[0]["suggested_keyword"] if sub_list else bench["name"]

    if explicit_kw:
        keyword = _sanitize_search_keyword(explicit_kw, fallback_kw)
    else:
        chars = list(text)
        for s_idx, e_idx in spans_to_strip:
            for i in range(max(0, s_idx), min(len(chars), e_idx)):
                chars[i] = " "
        residual = "".join(chars)
        for fpat in _FILLER_RES:
            residual = fpat.sub(" ", residual)

        # Pick highest-signal clause from multi-sentence residuals
        clauses = [c.strip() for c in _CLAUSE_SPLIT_RE.split(residual) if c.strip()]
        best_clause = ""
        best_clause_score = -1
        for clause in clauses:
            cand = _sanitize_search_keyword(clause, "")
            if not cand or cand == "香港 KOL":
                continue
            cjk_count = len(_HAS_CJK_RE.findall(cand))
            word_count = len(cand.split())
            c_score = cjk_count * 3 + min(word_count, 5) * 4 + min(len(cand), 24)
            # Bonus if clause contains a sector cue
            if _infer_sector_from_text(cand)[1]:
                c_score += 20
            if c_score > best_clause_score:
                best_clause_score = c_score
                best_clause = cand
        keyword = _sanitize_search_keyword(best_clause or residual, fallback_kw)

    # Hard-clamp ALL outputs so 100% of parsed briefs pass AnalyzeCampaignRequest with zero 422s
    budget_hkd = max(3_000, min(10_000_000, int(budget_hkd)))
    product_price_hkd = max(1, min(500_000, int(product_price_hkd)))
    content_format = (content_format.strip() or str(bench["formats"][0]))[:64]
    default_aud = (
        "香港本地消費者 (18–45歲)"
        if language == "Cantonese"
        else "Hong Kong Local Consumers 18–45"
    )
    target_audience = (target_audience.strip() or default_aud)[:48]
    if creator_tier not in ("any", "nano", "micro", "mid", "macro"):
        creator_tier = "any"
    if recency_window not in ("30d", "6m", "12m", "any"):
        recency_window = "12m"
    valid_plats = [p for p in platforms if p in PLATFORM_BY_ID]
    platforms = valid_plats or ["YouTube", "Instagram", "HK Media"]
    goal = (goal.strip() or "conversions")[:120]
    if len(goal) < 2:
        goal = "conversions"

    result: dict[str, Any] = {
        "brief_text": text[:2000],
        "language": language,
        "keyword": keyword[:45].strip() or "香港 KOL",
        "sector": sector[:64],
        "sector_label_zh": bench["label_zh"],
        "goal": goal,
        "mandatory_constraints": {
            "budget_hkd": budget_hkd,
            "product_price_hkd": product_price_hkd,
            "platforms": platforms,
            "market": market,
        },
        "preferences": {
            "creator_tier": creator_tier,
            "content_format": content_format,
            "target_audience": target_audience,
            "recency_window": recency_window,
        },
        "defaults_applied": defaults_applied,
        "field_sources": field_sources,
        "parser_mode": "deterministic",
    }

    if use_llm_polish and settings.llm_api_key.strip():
        llm_hint = _polish_brief_with_llm(text)
        if llm_hint:
            result["parser_mode"] = "deterministic+llm"
            if (
                not explicit_kw
                and isinstance(llm_hint.get("keyword"), str)
                and llm_hint["keyword"].strip()
            ):
                llm_kw = _sanitize_search_keyword(llm_hint["keyword"], result["keyword"])
                if llm_kw and len(llm_kw) <= 45:
                    result["keyword"] = llm_kw
            if (
                not sector_matched
                and isinstance(llm_hint.get("sector"), str)
                and llm_hint["sector"] in SECTOR_BENCHMARKS
            ):
                result["sector"] = llm_hint["sector"][:64]
                result["sector_label_zh"] = get_sector_benchmark(llm_hint["sector"])["label_zh"]
            if not audience_matched and isinstance(llm_hint.get("target_audience"), str):
                cand_aud = re.sub(r"\s+", " ", llm_hint["target_audience"]).strip()
                bad_aud = len(cand_aud) > 48 or any(
                    tok in cand_aud.lower()
                    for tok in (
                        "influencer",
                        "creator",
                        "kol",
                        "micro",
                        "nano",
                        "macro",
                        "months",
                        "days",
                        "youtube",
                        "instagram",
                        "threads",
                        "twitter",
                        "網紅",
                    )
                )
                if cand_aud and not bad_aud:
                    result["preferences"]["target_audience"] = cand_aud[:48]
            if not format_matched and isinstance(llm_hint.get("content_format"), str):
                cand_fmt = llm_hint["content_format"].strip()
                fmt_tokens = {
                    t for t in re.split(r"[\s,/&+]+", cand_fmt.lower()) if t
                }
                plat_only = fmt_tokens and fmt_tokens <= {
                    "youtube",
                    "yt",
                    "ig",
                    "instagram",
                    "threads",
                    "x",
                    "twitter",
                    "and",
                    "hk",
                    "media",
                }
                if cand_fmt and not plat_only:
                    result["preferences"]["content_format"] = cand_fmt[:64]

    # Final invariant enforcement after optional LLM polish
    result["keyword"] = _sanitize_search_keyword(result["keyword"], fallback_kw)[:45]
    result["preferences"]["content_format"] = str(result["preferences"]["content_format"])[:64]
    result["preferences"]["target_audience"] = str(result["preferences"]["target_audience"])[:48]

    return result


def _format_ai_insight(ins: AIInsight | None, risk_flags: list[Any]) -> dict[str, Any] | None:
    if not ins or ins.status != "completed":
        return None
    return {
        "status": ins.status,
        "summary": ins.summary,
        "brand_fit_notes": ins.brand_fit_notes,
        "hk_relevance_score": ins.hk_relevance_score,
        "creator_style": ins.creator_style,
        "topics": ins.topics,
        "risk_flags": risk_flags,
    }


def build_decision_report(
    *,
    sector: str,
    keyword: str,
    goal: str,
    language: str,
    budget_hkd: int,
    records: list[AcceptedRecord],
    insights_by_record: dict[str, AIInsight],
    track_b_rows: list[CommercialEvidence],
    linked_job_id: str,
    ai_configured: bool,
    platforms: list[str] | None = None,
    product_price_hkd: int | None = None,
    target_audience: str | None = None,
    content_format: str | None = None,
    creator_tier: str | None = None,
    recency_window: str = "12m",
    evidence_hashes_by_id: dict[str, str] | None = None,
) -> dict[str, Any]:
    bench = dict(get_sector_benchmark(sector))
    if product_price_hkd is not None and product_price_hkd > 0:
        bench["avg_order_hkd"] = float(product_price_hkd)
    cpm_hkd = int(bench["cpm_hkd"])
    now = utcnow()
    active_platforms = platforms or ["YouTube", "Instagram", "HK Media"]
    requested_tier = (creator_tier or "").strip().lower()
    if requested_tier in ("", "any", "all"):
        requested_tier = ""

    valid_track_b_by_creator: dict[str, CommercialEvidence] = {}
    for tb in track_b_rows:
        valid_until = tb.valid_until
        if valid_until.tzinfo is None:
            valid_until = valid_until.replace(tzinfo=now.tzinfo)
        if (
            tb.withdrawn_at is None
            and valid_until > now
            and tb.verified_linkage
            and tb.quote_type == "firm"
            and tb.quote_hkd is not None
            and tb.quote_hkd > 0
        ):
            valid_track_b_by_creator.setdefault(canonical_creator_key(tb.creator_name), tb)

    kol_records = [r for r in records if r.payload.get("platform") != "HK Web / Editorial"]
    editorial_records = [r for r in records if r.payload.get("platform") == "HK Web / Editorial"]

    creator_map: dict[str, dict[str, Any]] = {}
    for rec in kol_records:
        raw_creator = str(rec.payload.get("creator") or "Unknown Creator").strip()
        creator_name = raw_creator or "Unknown Creator"
        key = canonical_creator_key(creator_name)
        if not key or key == "unknown creator":
            key = f"__anon__{rec.id}"
        views = rec.payload.get("views")
        views_int = int(views) if isinstance(views, int) else None
        recent_median = (
            rec.payload.get("recent_median_views")
            if rec.payload.get("recent_median_views") is not None
            else rec.payload.get("median_views")
        )
        median_int = int(recent_median) if isinstance(recent_median, int) else None
        ins = insights_by_record.get(rec.id)
        video_item = {
            "title": str(rec.payload.get("title") or ""),
            "url": rec.url,
            "views": views_int,
            "published_at": rec.payload.get("published_at"),
        }
        extra_videos_raw = rec.payload.get("recent_videos")
        extra_videos: list[dict[str, Any]] = []
        if isinstance(extra_videos_raw, list):
            for ev in extra_videos_raw:
                if isinstance(ev, dict) and ev.get("url"):
                    ev_views = ev.get("views")
                    extra_videos.append(
                        {
                            "title": str(ev.get("title") or ""),
                            "url": str(ev.get("url")),
                            "views": int(ev_views) if isinstance(ev_views, int) else None,
                            "published_at": ev.get("published_at"),
                        }
                    )

        rec_captured_at = rec.captured_at
        if rec_captured_at is not None and rec_captured_at.tzinfo is None:
            rec_captured_at = rec_captured_at.replace(tzinfo=UTC)

        entry = creator_map.get(key)
        if entry is None:
            tb = valid_track_b_by_creator.get(canonical_creator_key(creator_name))
            best_views = views_int if views_int is not None else median_int
            quote_hkd = (
                int(tb.quote_hkd)
                if (tb is not None and tb.quote_hkd is not None)
                else estimate_kol_quote_hkd(best_views, cpm_hkd)
            )
            pricing_basis = "verified_track_b" if tb else "market_estimate"
            verified_median_views = (
                int(tb.median_views)
                if (tb is not None and tb.median_views is not None and tb.median_views > 0)
                else None
            )
            hk_share = tb.hk_audience_share if (tb and tb.hk_audience_share) else 0.80
            ir = tb.interaction_rate if (tb and tb.interaction_rate) else 0.045
            risk_flags = list(ins.risk_flags) if (ins and ins.risk_flags) else []
            safety_level = "review_recommended" if risk_flags else "low_risk"

            rec_social = rec.payload.get("social_links")
            social_links: dict[str, str] = dict(rec_social) if isinstance(rec_social, dict) else {}
            channel_url = rec.payload.get("channel_url")
            if channel_url and "youtube" not in social_links:
                social_links["youtube"] = str(channel_url)
            elif (
                str(rec.payload.get("platform") or "YouTube") == "YouTube"
                and "youtube" not in social_links
            ):
                social_links["youtube"] = rec.url
            rec_profiles = rec.payload.get("social_profiles")
            social_profiles: dict[str, Any] = (
                dict(rec_profiles) if isinstance(rec_profiles, dict) else {}
            )
            social_status = str(rec.payload.get("social_enrichment_status") or "youtube_only")
            raw_emails = rec.payload.get("contact_emails")
            contact_emails: list[str] = (
                [str(e).strip() for e in raw_emails if isinstance(e, str) and "@" in e]
                if isinstance(raw_emails, list)
                else []
            )

            merged_videos: list[dict[str, Any]] = []
            seen_vurls: set[str] = set()
            for v_cand in [video_item, *extra_videos]:
                vurl = str(v_cand.get("url") or "").strip()
                if vurl and vurl not in seen_vurls:
                    seen_vurls.add(vurl)
                    merged_videos.append(v_cand)
            freshness = compute_freshness(rec_captured_at, now)

            creator_map[key] = {
                "creator_name": creator_name,
                "platform": str(rec.payload.get("platform") or "YouTube"),
                "channel_url": channel_url,
                "social_links": social_links,
                "social_profiles": social_profiles,
                "social_enrichment_status": social_status,
                "contact_emails": list(dict.fromkeys(contact_emails)),
                "creator_tier": _classify_creator_tier(best_views),
                "sample_title": video_item["title"],
                "sample_url": rec.url,
                "published_at": rec.payload.get("published_at"),
                "observed_views": best_views,
                "median_views": verified_median_views,
                "videos_found": len(merged_videos),
                "all_videos": merged_videos,
                "quote_hkd": quote_hkd,
                "pricing_basis": pricing_basis,
                "track_b_reference": tb.source_reference if tb else None,
                "hk_audience_share": hk_share,
                "interaction_rate": ir,
                "brand_safety": safety_level,
                "raw_evidence_id": rec.raw_evidence_id,
                "record_id": rec.id,
                "_latest_captured_at": rec_captured_at,
                "captured_at": freshness["captured_at"],
                "age_hours": freshness["age_hours"],
                "freshness_status": freshness["freshness_status"],
                "ai_insight": _format_ai_insight(ins, risk_flags),
                "recommended_format": content_format.strip()
                if content_format and content_format.strip()
                else bench["formats"][0],
            }
        else:
            seen_vurls = {str(v.get("url") or "").strip() for v in entry["all_videos"]}
            for v_cand in [video_item, *extra_videos]:
                vurl = str(v_cand.get("url") or "").strip()
                if vurl and vurl not in seen_vurls:
                    seen_vurls.add(vurl)
                    entry["all_videos"].append(v_cand)
            entry["videos_found"] = len(entry["all_videos"])
            if rec_captured_at is not None and (
                entry["_latest_captured_at"] is None
                or rec_captured_at > entry["_latest_captured_at"]
            ):
                entry["_latest_captured_at"] = rec_captured_at
                freshness = compute_freshness(rec_captured_at, now)
                entry["captured_at"] = freshness["captured_at"]
                entry["age_hours"] = freshness["age_hours"]
                entry["freshness_status"] = freshness["freshness_status"]
            rec_social = rec.payload.get("social_links")
            if isinstance(rec_social, dict):
                for sk, sv in rec_social.items():
                    if sv and sk not in entry["social_links"]:
                        entry["social_links"][sk] = str(sv)
            rec_profiles = rec.payload.get("social_profiles")
            if isinstance(rec_profiles, dict):
                for pk, pv in rec_profiles.items():
                    if pk not in entry["social_profiles"]:
                        entry["social_profiles"][pk] = pv
            raw_emails = rec.payload.get("contact_emails")
            if isinstance(raw_emails, list):
                existing_emails = entry.setdefault("contact_emails", [])
                for em in raw_emails:
                    if isinstance(em, str) and "@" in em and em.strip() not in existing_emails:
                        existing_emails.append(em.strip())
            if rec.payload.get("social_enrichment_status") in (
                "public_metadata",
                "channel_linked",
                "login_walled",
            ):
                entry["social_enrichment_status"] = str(rec.payload["social_enrichment_status"])
            if not entry.get("channel_url") and rec.payload.get("channel_url"):
                entry["channel_url"] = rec.payload.get("channel_url")
                entry["social_links"].setdefault("youtube", str(entry["channel_url"]))
            cand_views = views_int if views_int is not None else median_int
            is_new_top = cand_views is not None and (
                entry["observed_views"] is None or cand_views > entry["observed_views"]
            )
            if is_new_top:
                entry["observed_views"] = cand_views
                entry["creator_tier"] = _classify_creator_tier(cand_views)
                entry["sample_title"] = video_item["title"]
                entry["sample_url"] = rec.url
                entry["published_at"] = rec.payload.get("published_at")
                entry["raw_evidence_id"] = rec.raw_evidence_id
                entry["record_id"] = rec.id
                if entry["pricing_basis"] == "market_estimate":
                    entry["quote_hkd"] = estimate_kol_quote_hkd(cand_views, cpm_hkd)
            if ins and ins.status == "completed" and (entry["ai_insight"] is None or is_new_top):
                risk_flags = list(ins.risk_flags) if ins.risk_flags else []
                entry["brand_safety"] = "review_recommended" if risk_flags else "low_risk"
                entry["ai_insight"] = _format_ai_insight(ins, risk_flags)

    tier_order = {"nano": 0, "micro": 1, "mid": 2, "macro": 3}
    active_platform_set = {p.lower() for p in active_platforms}
    base_ctr = float(bench["base_ctr"])
    base_cvr = float(bench["base_cvr"])
    base_aov = float(bench["avg_order_hkd"])
    base_margin = float(bench["margin"])
    goal_lower = goal.lower()
    fmt_lower = (content_format or "").lower()
    aud_lower = (target_audience or "").lower()

    for entry in creator_map.values():
        entry.pop("_latest_captured_at", None)
        quote_val = int(entry["quote_hkd"])
        est_views = _effective_kol_views(entry)
        est_clicks = est_views * base_ctr
        est_orders = est_clicks * base_cvr
        est_revenue = est_orders * base_aov
        est_net = est_revenue * base_margin - quote_val
        est_roas = round(est_revenue / quote_val, 2) if quote_val > 0 else 0.0
        fits_budget = quote_val <= budget_hkd
        c_tier = str(entry.get("creator_tier") or "unknown")
        tier_match = (not requested_tier) or (c_tier == requested_tier)
        tier_dist = (
            abs(tier_order[c_tier] - tier_order[requested_tier])
            if (requested_tier and c_tier in tier_order and requested_tier in tier_order)
            else 2
        )

        score = 44
        if fits_budget:
            score += 22
        elif quote_val > budget_hkd * 1.5:
            score -= 12

        if requested_tier:
            if c_tier == requested_tier:
                score += 15
            elif tier_dist == 1:
                score += 5
        else:
            score += 8

        if entry["pricing_basis"] == "verified_track_b":
            score += 8
        if entry.get("freshness_status") == "fresh":
            score += 6
        elif entry.get("freshness_status") == "aging":
            score += 3

        ai_ins = entry.get("ai_insight")
        if isinstance(ai_ins, dict) and ai_ins.get("hk_relevance_score") is not None:
            score += min(7, max(0, round(float(ai_ins["hk_relevance_score"]) / 15.0)))

        plat_match = entry["platform"].lower() in active_platform_set or any(
            k.lower() in active_platform_set for k in entry.get("social_links", {})
        )
        if plat_match:
            score += 3

        social_keys = entry.get("social_links", {})
        is_short_fmt = (
            fmt_lower
            and any(tok in fmt_lower for tok in ("reel", "short", "短片"))
            and ("instagram" in social_keys or "threads" in social_keys)
        )
        is_long_fmt = (
            fmt_lower
            and any(tok in fmt_lower for tok in ("review", "unbox", "評測", "開箱"))
            and entry["platform"] == "YouTube"
        )
        if is_short_fmt or is_long_fmt:
            score += 3

        if (
            aud_lower
            and any(tok in aud_lower for tok in ("hk", "香港", "local"))
            and float(entry.get("hk_audience_share") or 0.0) >= 0.75
        ):
            score += 3

        if "awareness" in goal_lower or "曝光" in goal_lower:
            views_per_1k_hkd = (est_views / max(1, quote_val)) * 100.0
            score += min(12, max(0, round(views_per_1k_hkd / 12.0)))
        else:
            score += min(12, max(-6, round(est_roas * 3.0)))

        entry["fit_score"] = max(15, min(99, score))
        entry["fits_budget"] = fits_budget
        entry["tier_match"] = tier_match
        entry["platform_match"] = plat_match
        entry["estimated_net_profit_hkd"] = round(est_net, 2)
        entry["estimated_roas"] = est_roas
        aqs = compute_creator_aqs(
            video_history=entry.get("all_videos"),
            observed_views=entry.get("observed_views"),
            social_links=entry.get("social_links"),
            contact_emails=entry.get("contact_emails"),
            brand_safe=entry.get("brand_safety") != "review_recommended",
        )
        entry["aqs_score"] = aqs["aqs_score"]
        entry["aqs_grade"] = aqs["aqs_grade"]
        entry["aqs_factors"] = aqs["aqs_factors"]
        entry["view_volatility"] = aqs["view_volatility"]

    kol_candidates = sorted(
        creator_map.values(),
        key=lambda c: (
            1 if c["fits_budget"] else 0,
            1 if (requested_tier and c.get("creator_tier") == requested_tier) else 0,
            1 if c.get("platform_match") else 0,
            1 if c["pricing_basis"] == "verified_track_b" else 0,
            c["fit_score"],
            c["estimated_net_profit_hkd"],
            c["observed_views"] or 0,
        ),
        reverse=True,
    )

    placements = [
        EligiblePlacement(
            evidence_id=c["record_id"],
            creator_name=c["creator_name"],
            platform=c["platform"],
            deliverable=c["recommended_format"],
            quote_hkd=int(c["quote_hkd"]),
            median_views=_effective_kol_views(c),
            hk_audience_share=float(c["hk_audience_share"]),
            interaction_rate=float(c["interaction_rate"]),
            utility=round(
                _effective_kol_views(c)
                * float(c["hk_audience_share"])
                * (1.0 + float(c["interaction_rate"]))
                * (1.35 if (requested_tier and c.get("tier_match")) else 1.0)
                * (1.15 if c.get("platform_match") else 0.85),
                2,
            ),
            source_reference=(
                c["track_b_reference"] or f"香港市場 CPM 基準估算 (HK${cpm_hkd}/千次觀看)"
            ),
        )
        for c in kol_candidates
    ]

    test_budget_hkd = max(3_000, int(round(budget_hkd * 0.6 / 500.0) * 500))
    full_plan = optimize_budget_dp(placements, budget_hkd, max_creators=5)
    test_plan = optimize_budget_dp(placements, test_budget_hkd, max_creators=3)

    est_impressions = full_plan["estimated_impressions"]
    allocated_spend = float(full_plan["total_allocated_hkd"])

    scenarios = _build_three_scenarios(
        impressions=est_impressions,
        base_ctr=bench["base_ctr"],
        base_cvr=bench["base_cvr"],
        value_per_conversion_hkd=bench["avg_order_hkd"],
        spend_hkd=allocated_spend,
        contribution_margin=bench["margin"],
    )

    payback_curve = compute_payback_curve(
        spend_hkd=allocated_spend,
        contribution_profit_hkd=float(scenarios["base"]["contribution_profit_hkd"]),
        days=30,
    )

    views_list = [c["observed_views"] for c in kol_candidates if c["observed_views"]]
    median_views = int(median(views_list)) if views_list else None
    platform_matrix = build_platform_matrix(sector, goal, budget_hkd, active_platforms)
    top_platform = platform_matrix[0]["platform"]

    selected_names = {s["creator_name"] for s in full_plan["selected"]}
    selected_candidate_rows = [
        c for c in kol_candidates if c["creator_name"] in selected_names
    ]
    kol_breakdown = build_kol_money_breakdown(
        selected_kols=selected_candidate_rows,
        base_ctr=float(bench["base_ctr"]),
        base_cvr=float(bench["base_cvr"]),
        aov=float(bench["avg_order_hkd"]),
        margin=float(bench["margin"]),
        active_platforms=active_platforms,
        default_format=bench["formats"][0],
    )

    freshness_summary = {
        "fresh": sum(1 for c in kol_candidates if c.get("freshness_status") == "fresh"),
        "aging": sum(1 for c in kol_candidates if c.get("freshness_status") == "aging"),
        "stale": sum(1 for c in kol_candidates if c.get("freshness_status") == "stale"),
    }
    diagnostics = compute_unit_economics_diagnostics(
        budget_hkd=budget_hkd,
        total_spend=allocated_spend,
        base_scenario=scenarios["base"],
        aov=float(bench["avg_order_hkd"]),
        margin=float(bench["margin"]),
        ltv_multiplier=1.0,
        kol_candidates=kol_candidates,
    )

    market_intelligence, intel_by_creator = build_market_intelligence(
        kol_candidates=kol_candidates,
        records=records,
        evidence_hashes_by_id=evidence_hashes_by_id,
    )
    for c in kol_candidates:
        c["intel"] = intel_by_creator.get(c["creator_name"])

    return {
        "query": {
            "sector": sector,
            "sector_label_zh": bench["label_zh"],
            "keyword": keyword,
            "goal": goal,
            "language": language,
            "budget_hkd": budget_hkd,
            "platforms": active_platforms,
            "product_price_hkd": product_price_hkd,
            "target_audience": target_audience,
            "content_format": content_format,
            "creator_tier": requested_tier or "any",
            "recency_window": recency_window,
        },
        "brief_context": {
            "goal": goal,
            "product_price_hkd": product_price_hkd or round(float(bench["avg_order_hkd"]), 2),
            "target_audience": target_audience or "Hong Kong General Consumers",
            "content_format": content_format or bench["formats"][0],
            "creator_tier": requested_tier or "any",
            "recency_window": recency_window,
        },
        "assumptions": {
            "aov_hkd": round(float(bench["avg_order_hkd"]), 2),
            "margin_pct": round(float(bench["margin"]) * 100.0, 1),
            "ctr_pct": round(float(bench["base_ctr"]) * 100.0, 2),
            "cvr_pct": round(float(bench["base_cvr"]) * 100.0, 2),
            "ltv_multiplier": 1.0,
        },
        "diagnostics": diagnostics,
        "provenance": {
            "linked_job_id": linked_job_id,
            "total_scraped_records": len(records),
            "kol_videos_scraped": len(kol_records),
            "hk_editorial_articles_scraped": len(editorial_records),
            "ai_configured": ai_configured,
            "freshness_summary": freshness_summary,
        },
        "executive_summary": {
            "recommended_platform": top_platform,
            "selected_kol_count": len(full_plan["selected"]),
            "allocated_budget_hkd": full_plan["total_allocated_hkd"],
            "expected_impressions": est_impressions,
            "expected_clicks": scenarios["base"]["expected_clicks"],
            "expected_conversions": scenarios["base"]["expected_conversions"],
            "expected_revenue_hkd": scenarios["base"]["attributed_revenue_hkd"],
            "net_profit_hkd": scenarios["base"]["net_profit_hkd"],
            "break_even_orders": scenarios["base"]["break_even_orders"],
            "expected_roas": scenarios["base"]["roas"],
            "expected_roi": scenarios["base"]["contribution_roi"],
            "payback_days": scenarios["base"]["payback_days"],
            "payback_weeks": scenarios["base"]["payback_weeks"],
        },
        "sector_trends": {
            "signal_count": len(records),
            "median_kol_views": median_views,
            "recommended_formats": bench["formats"],
            "editorial_headlines": [
                {
                    "title": str(e.payload.get("title") or ""),
                    "publisher": str(e.payload.get("creator") or "HK Media"),
                    "url": e.url,
                    "published_at": e.payload.get("published_at"),
                }
                for e in editorial_records[:12]
            ],
        },
        "platform_matrix": platform_matrix,
        "market_intelligence": market_intelligence,
        "kol_recommendations": kol_candidates[:45],
        "kol_breakdown": kol_breakdown,
        "full_plan": full_plan,
        "test_plan": test_plan,
        "scenarios": scenarios,
        "payback_curve": payback_curve,
    }


def resolve_export_simulation(
    report: dict[str, Any],
    *,
    selected_kol_names: list[str] | None = None,
    aov_override: float | None = None,
    margin_override: float | None = None,
    ltv_multiplier: float = 1.0,
    ctr_override: float | None = None,
    cvr_override: float | None = None,
) -> dict[str, Any]:
    q = report["query"]
    assump = report.get("assumptions") or {}
    candidates = report.get("kol_recommendations", [])
    if selected_kol_names is not None:
        wanted = {n.strip().lower() for n in selected_kol_names if n.strip()}
        chosen = (
            [c for c in candidates if str(c.get("creator_name", "")).lower() in wanted]
            if wanted
            else []
        )
    else:
        full_selected = report.get("full_plan", {}).get("selected", [])
        full_sel = {s["creator_name"].lower() for s in full_selected}
        chosen = [c for c in candidates if str(c.get("creator_name", "")).lower() in full_sel]

    eff_aov = aov_override
    if eff_aov is None:
        if assump.get("aov_hkd"):
            eff_aov = float(assump["aov_hkd"])
        elif q.get("product_price_hkd"):
            eff_aov = float(q["product_price_hkd"])
    eff_margin = margin_override
    if eff_margin is None and assump.get("margin_pct"):
        eff_margin = float(assump["margin_pct"]) / 100.0
    eff_ctr = ctr_override
    if eff_ctr is None and assump.get("ctr_pct") is not None:
        eff_ctr = float(assump["ctr_pct"]) / 100.0
    eff_cvr = cvr_override
    if eff_cvr is None and assump.get("cvr_pct") is not None:
        eff_cvr = float(assump["cvr_pct"]) / 100.0

    return simulate_custom_plan(
        selected_kols=chosen,
        sector=str(q.get("sector") or "Custom"),
        budget_hkd=int(q.get("budget_hkd") or 20000),
        platforms=q.get("platforms") or ["YouTube"],
        ctr_override=eff_ctr,
        cvr_override=eff_cvr,
        aov_override=eff_aov,
        margin_override=eff_margin,
        ltv_multiplier=ltv_multiplier,
    )


def render_plan_csv(
    report: dict[str, Any],
    *,
    sim: dict[str, Any] | None = None,
) -> str:
    active_sim = sim or resolve_export_simulation(report)
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(
        [
            "Creator",
            "Active Media",
            "Recommended Format",
            "Quote (HK$)",
            "Quote Status",
            "Expected Views",
            "CPM (HK$)",
            "Expected Clicks",
            "CPC (HK$)",
            "Expected Orders",
            "Expected Revenue (HK$)",
            "Net Profit After Ad Spend (HK$)",
            "Individual ROAS",
            "Individual ROI (%)",
            "Rationale",
            "Sample URL",
        ]
    )
    for k in active_sim.get("kol_breakdown", []):
        status_label = (
            "Verified Firm Quote"
            if k.get("pricing_basis") == "verified_track_b"
            else "Market Estimate"
        )
        writer.writerow(
            [
                k.get("creator_name", ""),
                " / ".join(k.get("active_media", [k.get("platform", "")])),
                k.get("recommended_format", ""),
                k.get("quote_hkd", 0),
                status_label,
                k.get("expected_views", 0),
                k.get("cpm_hkd") if k.get("cpm_hkd") is not None else "",
                k.get("expected_clicks", 0),
                k.get("cpc_hkd") if k.get("cpc_hkd") is not None else "",
                k.get("expected_orders", 0),
                k.get("expected_revenue_hkd", 0),
                k.get("net_profit_hkd", 0),
                f"{k['individual_roas']}x" if k.get("individual_roas") is not None else "",
                f"{k['individual_roi_pct']}%" if k.get("individual_roi_pct") is not None else "",
                k.get("rationale", ""),
                k.get("sample_url", ""),
            ]
        )
    return buf.getvalue()


def render_printable_html_report(
    report: dict[str, Any],
    company_name: str,
    *,
    sim: dict[str, Any] | None = None,
) -> str:
    q = report["query"]
    active_sim = sim or resolve_export_simulation(report)
    sc = active_sim["scenarios"]
    base = sc["base"]
    cons = sc["conservative"]
    opt = sc["optimistic"]
    assumptions = active_sim["assumptions"]

    total_spend = active_sim["total_spend_hkd"]
    total_views = active_sim["estimated_impressions"]
    payback = (
        f"{base['payback_days']} 日 (約 {base['payback_weeks']} 星期)"
        if base["payback_days"] is not None
        else "30 日內未回本"
    )
    break_even_txt = (
        f"{base['break_even_orders']:,} 單" if base.get("break_even_orders") is not None else "—"
    )
    net_profit = float(base.get("net_profit_hkd") or 0.0)
    net_profit_color = "#059669" if net_profit >= 0 else "#E11D48"
    net_profit_txt = f"+HK${net_profit:,.0f}" if net_profit >= 0 else f"-HK${abs(net_profit):,.0f}"
    roi_pct_txt = (
        f"{round(base['contribution_roi'] * 100, 1)}%"
        if base.get("contribution_roi") is not None
        else "—"
    )

    scenario_rows = ""
    for item in (cons, base, opt):
        np_val = float(item.get("net_profit_hkd") or 0.0)
        np_cls = "#059669" if np_val >= 0 else "#E11D48"
        np_txt = f"+HK${np_val:,.0f}" if np_val >= 0 else f"-HK${abs(np_val):,.0f}"
        pb_txt = f"{item['payback_days']} 日" if item.get("payback_days") is not None else "—"
        roas_txt = f"{item['roas']}×" if item.get("roas") is not None else "—"
        scenario_rows += (
            f"<tr>"
            f"<td><strong>{html.escape(item['label'])}</strong></td>"
            f"<td class='num'>{item.get('expected_views', total_views):,}</td>"
            f"<td class='num'>{item['expected_clicks']:,.0f}</td>"
            f"<td class='num'>{item['expected_conversions']:,.1f}</td>"
            f"<td class='num'>HK${item['attributed_revenue_hkd']:,.0f}</td>"
            f"<td class='num' style='color:{np_cls};font-weight:700'>{np_txt}</td>"
            f"<td class='num'>{roas_txt}</td>"
            f"<td class='num'>{pb_txt}</td>"
            f"</tr>"
        )

    kol_rows = ""
    for k in active_sim.get("kol_breakdown", []):
        media_str = " · ".join(k.get("active_media", [k.get("platform", "")]))
        basis_txt = "已核實" if k.get("pricing_basis") == "verified_track_b" else "估算價"
        k_np = float(k.get("net_profit_hkd") or 0.0)
        k_cls = "#059669" if k_np >= 0 else "#E11D48"
        k_np_txt = f"+HK${k_np:,.0f}" if k_np >= 0 else f"-HK${abs(k_np):,.0f}"
        k_roi = f"{k['individual_roi_pct']}%" if k.get("individual_roi_pct") is not None else "—"
        k_cpm = f"HK${k['cpm_hkd']:.0f}" if k.get("cpm_hkd") is not None else "—"
        k_cpc = f"HK${k['cpc_hkd']:.1f}" if k.get("cpc_hkd") is not None else "—"
        kol_rows += (
            f"<tr>"
            f"<td><strong>{html.escape(k['creator_name'])}</strong>"
            f"<div class='sub'>{html.escape(k.get('recommended_format', ''))}</div></td>"
            f"<td>{html.escape(media_str)}</td>"
            f"<td class='num'>HK${k['quote_hkd']:,}<div class='sub'>{basis_txt}</div></td>"
            f"<td class='num'>{k['expected_views']:,}<div class='sub'>CPM {k_cpm}</div></td>"
            f"<td class='num'>{k['expected_clicks']:,.0f}<div class='sub'>CPC {k_cpc}</div></td>"
            f"<td class='num'>{k['expected_orders']:,.1f}</td>"
            f"<td class='num'>HK${k['expected_revenue_hkd']:,.0f}</td>"
            f"<td class='num' style='color:{k_cls};font-weight:700'>"
            f"{k_np_txt}<div class='sub'>ROI {k_roi}</div></td>"
            f"<td class='rationale'>{html.escape(k.get('rationale', ''))}</td>"
            f"</tr>"
        )

    prov_job = html.escape(report["provenance"]["linked_job_id"])
    sector_label = html.escape(str(q.get("sector_label_zh") or q.get("sector") or ""))
    meta_line = (
        f"品牌：{html.escape(company_name)} · 行業：{sector_label} · "
        f"關鍵字：{html.escape(q['keyword'])} · 已選 {active_sim['selected_count']} 位 KOL"
    )
    ltv_mult = float(assumptions.get("ltv_multiplier") or 1.0)
    assump_line = (
        f"計算假設：產品單價 (AOV) HK${assumptions['aov_hkd']:,.0f} · "
        f"複購 LTV {ltv_mult:.1f}× · "
        f"毛利率 {assumptions['margin_pct']}% · 基準 CTR {assumptions['ctr_pct']}% · "
        f"基準 CVR {assumptions['cvr_pct']}%（純確定性 Python 財務公式，零 LLM 算術）"
    )
    return f"""<!doctype html>
<html lang="zh-HK"><head><meta charset="utf-8">
<title>Harbourline 廣告投資回報決策報告 — {html.escape(q["keyword"])}</title>
<style>
  body {{ font-family: Inter, 'Noto Sans TC', system-ui, sans-serif; color: #0F172A;
         max-width: 1040px; margin: 32px auto; padding: 0 24px; line-height: 1.5; }}
  h1 {{ font-size: 22px; margin: 0; letter-spacing: -0.02em; }}
  h2 {{ font-size: 15px; margin: 28px 0 8px; letter-spacing: -0.01em; color: #0F172A; }}
  .grid {{ display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin: 20px 0; }}
  .kpi {{ border: 1px solid #E2E8F0; border-radius: 12px;
          padding: 14px 16px; background: #F8FAFC; }}
  .kpi span {{ font-size: 11px; color: #64748B; display: block; margin-bottom: 4px; }}
  .kpi strong {{ font-size: 19px; font-variant-numeric: tabular-nums; display: block; }}
  .kpi small {{ font-size: 11px; color: #64748B; }}
  table {{ width: 100%; border-collapse: collapse; margin-top: 8px; font-size: 12px; }}
  th, td {{ border-bottom: 1px solid #E2E8F0; padding: 9px 8px;
            text-align: left; vertical-align: top; }}
  th {{ background: #F8FAFC; font-weight: 600; color: #475569; white-space: nowrap; }}
  td.num, th.num {{ text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }}
  .sub {{ font-size: 10px; color: #64748B; font-weight: 400; margin-top: 2px; }}
  .rationale {{ max-width: 220px; font-size: 11px; color: #334155; }}
  .meta {{ color: #64748B; font-size: 12px; margin: 6px 0 0; }}
  .assump {{ background: #EFF6FF; border: 1px solid #BFDBFE; color: #1E3A8A; border-radius: 10px;
             padding: 10px 14px; font-size: 12px; margin-top: 14px; }}
  .btn {{ padding: 8px 14px; border-radius: 8px; border: 1px solid #CBD5E1;
          background: #0F172A; color: #fff; cursor: pointer; font-size: 12px; font-weight: 600; }}
  @media print {{ .no-print {{ display: none; }} body {{ margin: 0; max-width: 100%; }} }}
</style></head><body>
<div style="display:flex;justify-content:space-between;align-items:center;">
  <div>
    <h1>Harbourline 廣告投資回報與 KOL 決策報告</h1>
    <p class="meta">{meta_line}</p>
  </div>
  <button class="no-print btn" onclick="window.print()">列印 / 儲存 PDF</button>
</div>
<div class="assump">{assump_line}</div>

<div class="grid">
  <div class="kpi">
    <span>投放總成本 (Total Spend)</span>
    <strong>HK${total_spend:,}</strong>
    <small>預算上限 HK${q["budget_hkd"]:,} · 使用率 {active_sim["utilization_pct"]}%</small>
  </div>
  <div class="kpi">
    <span>預計總觀看 / 點擊</span>
    <strong>{total_views:,} 次</strong>
    <small>約 {base["expected_clicks"]:,.0f} 點擊 ·
      {base["expected_conversions"]:,.1f} 宗訂單</small>
  </div>
  <div class="kpi">
    <span>預計帶動營業額 (Revenue)</span>
    <strong>HK${base["attributed_revenue_hkd"]:,.0f}</strong>
    <small>預期 ROAS {f"{base['roas']:.2f}×" if base.get("roas") is not None else "—"}
      · 回本需 {break_even_txt}</small>
  </div>
  <div class="kpi">
    <span>扣除廣告費後淨利潤 (Net Profit)</span>
    <strong style="color:{net_profit_color}">{net_profit_txt}</strong>
    <small>淨 ROI {roi_pct_txt} · 預計 {payback}</small>
  </div>
</div>

<h2>情境潛力分析（保守底線 vs 基準預測 vs 樂觀潛力）</h2>
<table>
  <thead>
    <tr>
      <th>情境</th><th class="num">預計觀看</th><th class="num">預計點擊</th>
      <th class="num">預計訂單</th><th class="num">預計營業額</th>
      <th class="num">扣除廣告費淨利潤</th><th class="num">ROAS</th><th class="num">回本期</th>
    </tr>
  </thead>
  <tbody>{scenario_rows}</tbody>
</table>

<h2>已選 KOL 貢獻與使用媒體明細（{active_sim["selected_count"]} 位）</h2>
<table>
  <thead>
    <tr>
      <th>創作者 / 內容形式</th><th>活躍媒體與平台</th><th class="num">報價</th>
      <th class="num">預計觀看 / CPM</th><th class="num">點擊 / CPC</th>
      <th class="num">訂單</th><th class="num">帶動營業額</th>
      <th class="num">淨利潤 / ROI</th><th>推薦理由</th>
    </tr>
  </thead>
  <tbody>{kol_rows}</tbody>
</table>

<p class="meta" style="margin-top:28px">
  公開數據擷取審計編號 (Provenance Job ID)：{prov_job} · 報告由 Harbourline 確定性引擎生成
</p>
</body></html>"""
