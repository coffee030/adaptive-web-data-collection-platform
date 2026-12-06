import csv
import html
import io
import math
from statistics import median
from typing import Any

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


def build_kol_money_breakdown(
    *,
    selected_kols: list[dict[str, Any]],
    base_ctr: float,
    base_cvr: float,
    aov: float,
    margin: float,
    active_platforms: list[str],
    default_format: str,
) -> list[dict[str, Any]]:
    total_spend = sum(max(0, int(k.get("quote_hkd") or 0)) for k in selected_kols)
    rows: list[dict[str, Any]] = []
    for k in selected_kols:
        quote_hkd = max(0, int(k.get("quote_hkd") or 0))
        views = max(8_000, int(k.get("observed_views") or k.get("median_views") or 18_000))
        primary_platform = str(k.get("platform") or "YouTube")
        media_channels = [primary_platform]
        for p in active_platforms:
            if p != primary_platform and p not in media_channels:
                media_channels.append(p)
        clicks = views * base_ctr
        orders = clicks * base_cvr
        revenue = orders * aov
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
) -> dict[str, Any]:
    bench = get_sector_benchmark(sector)
    base_ctr = ctr_override if ctr_override is not None else float(bench["base_ctr"])
    base_cvr = cvr_override if cvr_override is not None else float(bench["base_cvr"])
    aov = aov_override if aov_override is not None else float(bench["avg_order_hkd"])
    margin = margin_override if margin_override is not None else float(bench["margin"])

    total_spend = sum(max(0, int(k.get("quote_hkd") or 0)) for k in selected_kols)
    total_impressions = sum(
        max(8_000, int(k.get("observed_views") or k.get("median_views") or 18_000))
        for k in selected_kols
    )
    remaining = max(0, budget_hkd - total_spend)
    over_budget = max(0, total_spend - budget_hkd)
    utilization_pct = round((total_spend / budget_hkd) * 100.0, 1) if budget_hkd > 0 else 0.0

    scenarios = {
        "conservative": compute_payback_scenario(
            label="保守底線 (Conservative)",
            impressions=total_impressions,
            ctr=base_ctr * 0.7,
            cvr=base_cvr * 0.75,
            value_per_conversion_hkd=aov,
            spend_hkd=float(total_spend),
            contribution_margin=margin,
        ),
        "base": compute_payback_scenario(
            label="基準預測 (Base)",
            impressions=total_impressions,
            ctr=base_ctr,
            cvr=base_cvr,
            value_per_conversion_hkd=aov,
            spend_hkd=float(total_spend),
            contribution_margin=margin,
        ),
        "optimistic": compute_payback_scenario(
            label="樂觀潛力 (Optimistic)",
            impressions=total_impressions,
            ctr=base_ctr * 1.35,
            cvr=base_cvr * 1.25,
            value_per_conversion_hkd=aov,
            spend_hkd=float(total_spend),
            contribution_margin=margin,
        ),
    }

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
        active_platforms=active_platforms,
        default_format=bench["formats"][0],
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
        },
        "scenarios": scenarios,
        "payback_curve": payback_curve,
        "platform_breakdown": platform_breakdown,
        "kol_breakdown": kol_breakdown,
    }


def _classify_creator_tier(views: int | None) -> str:
    v = views or 0
    if v >= 500_000:
        return "macro"
    if v >= 100_000:
        return "mid"
    if v >= 10_000:
        return "micro"
    return "nano"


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
        ):
            valid_track_b_by_creator.setdefault(tb.creator_name.lower(), tb)

    kol_records = [r for r in records if r.payload.get("platform") != "HK Web / Editorial"]
    editorial_records = [r for r in records if r.payload.get("platform") == "HK Web / Editorial"]

    creator_map: dict[str, dict[str, Any]] = {}
    for rec in kol_records:
        creator_name = str(rec.payload.get("creator") or "Unknown Creator").strip()
        key = creator_name.lower()
        views = rec.payload.get("views")
        views_int = int(views) if isinstance(views, int) else None
        ins = insights_by_record.get(rec.id)
        video_item = {
            "title": str(rec.payload.get("title") or ""),
            "url": rec.url,
            "views": views_int,
            "published_at": rec.payload.get("published_at"),
        }

        entry = creator_map.get(key)
        if entry is None:
            tb = valid_track_b_by_creator.get(key)
            quote_hkd = (
                tb.quote_hkd
                if (tb and tb.quote_hkd)
                else estimate_kol_quote_hkd(views_int, cpm_hkd)
            )
            pricing_basis = "verified_track_b" if tb else "market_estimate"
            hk_share = tb.hk_audience_share if (tb and tb.hk_audience_share) else 0.80
            ir = tb.interaction_rate if (tb and tb.interaction_rate) else 0.045
            risk_flags = list(ins.risk_flags) if (ins and ins.risk_flags) else []
            safety_level = "review_recommended" if risk_flags else "low_risk"

            rec_social = rec.payload.get("social_links")
            social_links: dict[str, str] = dict(rec_social) if isinstance(rec_social, dict) else {}
            channel_url = rec.payload.get("channel_url")
            if channel_url and "youtube" not in social_links:
                social_links["youtube"] = str(channel_url)
            rec_profiles = rec.payload.get("social_profiles")
            social_profiles: dict[str, Any] = (
                dict(rec_profiles) if isinstance(rec_profiles, dict) else {}
            )
            social_status = str(rec.payload.get("social_enrichment_status") or "youtube_only")

            creator_map[key] = {
                "creator_name": creator_name,
                "platform": str(rec.payload.get("platform") or "YouTube"),
                "channel_url": channel_url,
                "social_links": social_links,
                "social_profiles": social_profiles,
                "social_enrichment_status": social_status,
                "creator_tier": _classify_creator_tier(views_int),
                "sample_title": video_item["title"],
                "sample_url": rec.url,
                "published_at": rec.payload.get("published_at"),
                "observed_views": views_int,
                "videos_found": 1,
                "all_videos": [video_item],
                "quote_hkd": quote_hkd,
                "pricing_basis": pricing_basis,
                "track_b_reference": tb.source_reference if tb else None,
                "hk_audience_share": hk_share,
                "interaction_rate": ir,
                "brand_safety": safety_level,
                "raw_evidence_id": rec.raw_evidence_id,
                "record_id": rec.id,
                "ai_insight": (
                    {
                        "status": ins.status,
                        "summary": ins.summary,
                        "brand_fit_notes": ins.brand_fit_notes,
                        "hk_relevance_score": ins.hk_relevance_score,
                        "creator_style": ins.creator_style,
                        "topics": ins.topics,
                        "risk_flags": risk_flags,
                    }
                    if ins and ins.status == "completed"
                    else None
                ),
                "recommended_format": content_format.strip()
                if content_format and content_format.strip()
                else bench["formats"][0],
            }
        else:
            entry["videos_found"] += 1
            entry["all_videos"].append(video_item)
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
            if rec.payload.get("social_enrichment_status") in (
                "public_metadata",
                "channel_linked",
                "login_walled",
            ):
                entry["social_enrichment_status"] = str(rec.payload["social_enrichment_status"])
            if not entry.get("channel_url") and rec.payload.get("channel_url"):
                entry["channel_url"] = rec.payload.get("channel_url")
                entry["social_links"].setdefault("youtube", str(entry["channel_url"]))
            is_new_top = views_int is not None and (
                entry["observed_views"] is None or views_int > entry["observed_views"]
            )
            if is_new_top:
                entry["observed_views"] = views_int
                entry["creator_tier"] = _classify_creator_tier(views_int)
                entry["sample_title"] = video_item["title"]
                entry["sample_url"] = rec.url
                entry["published_at"] = rec.payload.get("published_at")
                entry["raw_evidence_id"] = rec.raw_evidence_id
                entry["record_id"] = rec.id
                if entry["pricing_basis"] == "market_estimate":
                    entry["quote_hkd"] = estimate_kol_quote_hkd(views_int, cpm_hkd)
            if ins and ins.status == "completed" and (entry["ai_insight"] is None or is_new_top):
                risk_flags = list(ins.risk_flags) if ins.risk_flags else []
                entry["brand_safety"] = "review_recommended" if risk_flags else "low_risk"
                entry["ai_insight"] = {
                    "status": ins.status,
                    "summary": ins.summary,
                    "brand_fit_notes": ins.brand_fit_notes,
                    "hk_relevance_score": ins.hk_relevance_score,
                    "creator_style": ins.creator_style,
                    "topics": ins.topics,
                    "risk_flags": risk_flags,
                }

    kol_candidates = sorted(
        creator_map.values(),
        key=lambda c: (
            1 if (requested_tier and c.get("creator_tier") == requested_tier) else 0,
            1 if c["pricing_basis"] == "verified_track_b" else 0,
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
            median_views=max(8_000, c["observed_views"] or 18_000),
            hk_audience_share=float(c["hk_audience_share"]),
            interaction_rate=float(c["interaction_rate"]),
            utility=round(
                max(8_000, c["observed_views"] or 18_000)
                * float(c["hk_audience_share"])
                * (1.0 + float(c["interaction_rate"])),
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

    scenarios = {
        "conservative": compute_payback_scenario(
            label="保守底線 (Conservative)",
            impressions=est_impressions,
            ctr=bench["base_ctr"] * 0.7,
            cvr=bench["base_cvr"] * 0.75,
            value_per_conversion_hkd=bench["avg_order_hkd"],
            spend_hkd=allocated_spend,
            contribution_margin=bench["margin"],
        ),
        "base": compute_payback_scenario(
            label="基準預測 (Base)",
            impressions=est_impressions,
            ctr=bench["base_ctr"],
            cvr=bench["base_cvr"],
            value_per_conversion_hkd=bench["avg_order_hkd"],
            spend_hkd=allocated_spend,
            contribution_margin=bench["margin"],
        ),
        "optimistic": compute_payback_scenario(
            label="樂觀潛力 (Optimistic)",
            impressions=est_impressions,
            ctr=bench["base_ctr"] * 1.35,
            cvr=bench["base_cvr"] * 1.25,
            value_per_conversion_hkd=bench["avg_order_hkd"],
            spend_hkd=allocated_spend,
            contribution_margin=bench["margin"],
        ),
    }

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
    ] or kol_candidates[:2]
    kol_breakdown = build_kol_money_breakdown(
        selected_kols=selected_candidate_rows,
        base_ctr=float(bench["base_ctr"]),
        base_cvr=float(bench["base_cvr"]),
        aov=float(bench["avg_order_hkd"]),
        margin=float(bench["margin"]),
        active_platforms=active_platforms,
        default_format=bench["formats"][0],
    )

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
        },
        "brief_context": {
            "goal": goal,
            "product_price_hkd": product_price_hkd or round(float(bench["avg_order_hkd"]), 2),
            "target_audience": target_audience or "Hong Kong General Consumers",
            "content_format": content_format or bench["formats"][0],
            "creator_tier": requested_tier or "any",
        },
        "assumptions": {
            "aov_hkd": round(float(bench["avg_order_hkd"]), 2),
            "margin_pct": round(float(bench["margin"]) * 100.0, 1),
            "ctr_pct": round(float(bench["base_ctr"]) * 100.0, 2),
            "cvr_pct": round(float(bench["base_cvr"]) * 100.0, 2),
        },
        "provenance": {
            "linked_job_id": linked_job_id,
            "total_scraped_records": len(records),
            "kol_videos_scraped": len(kol_records),
            "hk_editorial_articles_scraped": len(editorial_records),
            "ai_configured": ai_configured,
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
) -> dict[str, Any]:
    q = report["query"]
    candidates = report.get("kol_recommendations", [])
    if selected_kol_names:
        wanted = {n.strip().lower() for n in selected_kol_names if n.strip()}
        chosen = [c for c in candidates if str(c.get("creator_name", "")).lower() in wanted]
    else:
        full_selected = report.get("full_plan", {}).get("selected", [])
        full_sel = {s["creator_name"].lower() for s in full_selected}
        chosen = [c for c in candidates if str(c.get("creator_name", "")).lower() in full_sel]
        if not chosen:
            chosen = candidates[:3]

    return simulate_custom_plan(
        selected_kols=chosen,
        sector=str(q.get("sector") or "Custom"),
        budget_hkd=int(q.get("budget_hkd") or 20000),
        platforms=q.get("platforms") or ["YouTube"],
        aov_override=aov_override,
        margin_override=margin_override,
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
    assump_line = (
        f"計算假設：產品單價 (AOV) HK${assumptions['aov_hkd']:,.0f} · "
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
    <small>預期 ROAS {base["roas"] or "—"}× · 回本需 {break_even_txt}</small>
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
