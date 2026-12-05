import pandas as pd
import requests
import re
import time
import urllib.parse

# 1. قراءة ملف الإكسل وتنظيف أسماء الأعمدة
file_path = "yehya123455 (3).xls"
df = pd.read_excel(file_path)
df.columns = df.columns.astype(str).str.strip()

def safe_int(val, default=0):
    try:
        if pd.isna(val):
            return default
        clean_val = re.sub(r'[^\d\-]', '', str(val).split('.')[0])
        return int(clean_val) if clean_val and clean_val != '-' else default
    except Exception:
        return default

def safe_float(val, default=0.0):
    try:
        if pd.isna(val):
            return default
        clean_val = re.sub(r'[^\d\.\-]', '', str(val))
        return float(clean_val) if clean_val and clean_val not in ['-', '.'] else default
    except Exception:
        return default

# 2. تنظيف وتظبيط اسم المنتج وفصل الأرقام عن الحروف
def clean_product_name(name):
    if pd.isna(name):
        return ""
    text = str(name).strip().replace(",", " ")
    # فصل الحروف العربية عن الأرقام الملتصقة بها (مثل: ايراني950 -> ايراني 950)
    text = re.sub(r'([\u0600-\u06FF])(\d)', r'\1 \2', text)
    text = re.sub(r'(\d)([\u0600-\u06FF])', r'\1 \2', text)
    # توحيد صيغ الأوزان والأحجام
    text = re.sub(r'(\d+)\s*غ\b', r'\1 غرام', text)
    text = re.sub(r'(\d+)\s*ك\b', r'\1 كيلو', text)
    text = re.sub(r'(\d+)\s*مل\b', r'\1 مل', text)
    text = re.sub(r'(\d+)\s*ل\b', r'\1 لتر', text)
    text = text.replace("الفلشطينية", "الفلسطينية")
    return re.sub(r'\s+', ' ', text).strip()

# 3. جلب الصورة عبر الباركود من Open Food Facts
def get_image_by_barcode(barcode):
    if not barcode or not barcode.isdigit():
        return None
    url = f"https://world.openfoodfacts.org/api/v0/product/{barcode}.json"
    try:
        res = requests.get(url, timeout=4)
        if res.status_code == 200 and res.json().get("status") == 1:
            product = res.json().get("product", {})
            return product.get("image_front_url") or product.get("image_url")
    except Exception:
        pass
    return None

# 4. جلب الصورة عبر الاسم (Open Food Facts + بحث صور Bing المباشر للمنتجات اللبنانية)
def get_image_by_name(name):
    if not name:
        return ""
    search_query = re.sub(r'\d+\s*(غرام|كيلو|مل|لتر)', '', name).strip()
    
    # المحاولة 1: Open Food Facts
    try:
        res = requests.get(
            "https://world.openfoodfacts.org/cgi/search.pl",
            params={"search_terms": search_query, "search_simple": 1, "action": "process", "json": 1, "page_size": 1},
            timeout=4
        )
        if res.status_code == 200:
            products = res.json().get("products", [])
            if products:
                img = products[0].get("image_front_url") or products[0].get("image_url")
                if img:
                    return img
    except Exception:
        pass

    # المحاولة 2: جلب أول صورة مطابقة من بحث الصور للمنتجات المحلية والعربية
    try:
        query_encoded = urllib.parse.quote(f"{search_query} منتج")
        headers = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"}
        bing_url = f"https://www.bing.com/images/search?q={query_encoded}&first=1"
        res = requests.get(bing_url, headers=headers, timeout=4)
        if res.status_code == 200:
            matches = re.findall(r'murl&quot;:&quot;(https?://[^&]+?\.(?:jpg|jpeg|png|webp))', res.text, re.IGNORECASE)
            if matches:
                return matches[0]
    except Exception:
        pass

    return ""

cleaned_rows = []
total = len(df)
print(f"🚀 بدء معالجة كامل الكتالوج ({total} منتج)...")

for index, row in df.iterrows():
    raw_name = row.iloc[2] if len(row) > 2 else ""
    clean_name = clean_product_name(raw_name)
    
    if not clean_name:
        continue

    raw_bc = row.iloc[1] if len(row) > 1 else ""
    barcode = str(raw_bc).split('.')[0].strip() if pd.notna(raw_bc) else ""
    if barcode in ["nan", "None", "-"]:
        barcode = ""
    
    image_url = get_image_by_barcode(barcode)
    if not image_url:
        image_url = get_image_by_name(clean_name)
        time.sleep(0.15)

    cleaned_rows.append({
        "id": safe_int(row.iloc[0], default=index + 1),
        "name": clean_name,
        "barcode": barcode,
        "cost": safe_float(row.iloc[5] if len(row) > 5 else 0, 0.0),
        "price": safe_float(row.iloc[6] if len(row) > 6 else 0, 0.0),
        "stock": safe_int(row.iloc[7] if len(row) > 7 else 0, 0),
        "image": image_url or ""
    })

    # طباعة التقدم وحفظ النسخة الاحتياطية كل 250 منتج
    if (index + 1) % 250 == 0:
        print(f"💾 تم إنجاز وحفظ {index + 1} من {total} منتج...")
        pd.DataFrame(cleaned_rows).to_csv("ready_for_firebase.csv", index=False, encoding="utf-8-sig")

pd.DataFrame(cleaned_rows).to_csv("ready_for_firebase.csv", index=False, encoding="utf-8-sig")
print(f"\n🎉 اكتملت العملية بالكامل! تم تجهيز {len(cleaned_rows)} منتج في ملف: ready_for_firebase.csv")