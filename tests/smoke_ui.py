"""UI regression checks against a read/write mock. No production requests or credentials."""
import os, re
from datetime import datetime, timezone
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

URL = os.environ.get("SYSTEM_UI_URL", "http://127.0.0.1:8847")
now = datetime.now(timezone.utc).isoformat()
fixtures = {
    "products": [{"id":"p1","name":"أقلام رصاص","code":"ART-12","sell_price":1250,"buy_price":500,"qty":20,"main_qty":30},
                 {"id":"p2","name":"دفتر A4","code":"NOTE","sell_price":2500,"buy_price":1000,"qty":4,"main_qty":12}],
    "customers":[{"id":"c1","name":"أحمد حسين","phone":"07701234567"}],
    "sales":[{"id":"s1","customer_id":"c1","date":now,"total":5000,"discount":0,"paid":1000}],
    "sale_items":[{"sale_id":"s1","product_id":"p2","qty":2,"name":"دفتر A4","sell_price":2500,"buy_price":1000}],
    "payments":[{"id":"py1","sale_id":"s1","customer_id":"c1","amount":1000,"date":now}],
    "expenses":[{"id":"e1","name":"نقل بضاعة","amount":750,"date":now}],
}
calls = []
session = {"user":{"id":"ui-smoke-user"}}
mock = """window.supabase={createClient:()=>({
 auth:{getSession:async()=>({data:{session:SESSION}}),onAuthStateChange:()=>{},
       signInWithPassword:async()=>({error:{message:"بيانات الدخول غير صحيحة"}})},
 from(table){
   const q={select:()=>q,eq:()=>q,order:()=>q,range:async()=>({data:DB[table],error:null}),
     upsert:async(rows)=>{window.__requests.push([table,rows]);return {data:rows,error:null}}};
   return q;
 },
 async rpc(key,args){
   window.__requests.push([key,args]);
   if(key==="move_product_stock"){
     const row=DB.products.find(x=>x.id===args.p_product_id)||DB.products[0];
     return {data:{...row,qty:row.qty+2,main_qty:row.main_qty-2}};
   }
   if(key==="save_inventory_sale") return {data:{sale:{id:args.p_id,date:args.p_date,
    customer_id:args.p_customer_id,total:args.p_paid,paid:args.p_paid,discount:args.p_discount},
    items:[],products:[],payments:[]}};
   return {error:{message:"Unexpected request",code:"mock"}};
 }
})};window.__requests=[];"""
import json
def setup(page, signed=True):
    errors=[]
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.route(re.compile(r".*supabase-js.*"), lambda route: route.fulfill(
        content_type="application/javascript",
        body=mock.replace("SESSION",json.dumps(session if signed else None)).replace("DB",json.dumps(fixtures,ensure_ascii=False))))
    page.route(re.compile(r".*supabase\.co/.*"),lambda route:route.abort())
    page.route(re.compile(r".*chart\.umd\.min\.js"),lambda route: (
        calls.append("charts"),route.fulfill(content_type="application/javascript",body="window.Chart=class{destroy(){}};"))[-1])
    page.goto(URL,wait_until="domcontentloaded")
    return errors

def tab(page,name): page.locator(f"#bottomnav [data-goto={name}]").click()
def no_overflow(page):
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    assert page.evaluate("content.scrollWidth <= content.clientWidth")

def stable_type(page, selector, value, first=False):
    field=page.locator(selector)
    field.evaluate("(e)=>window.__field=e")
    field.click()
    if first: field.press("Home")
    for char in value: page.keyboard.insert_text(char)
    assert field.evaluate("(e)=>e===window.__field && document.activeElement===e")
    return field

with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"),args=["--no-sandbox"])
    auth=browser.new_page(viewport={"width":390,"height":844}, is_mobile=True, has_touch=True)
    auth_errors=setup(auth,False)
    expect(auth.locator("#auth-form")).to_be_visible()
    auth.locator("#auth-email").fill("demo@example.com")
    auth.locator("#auth-pass").fill("invalid")
    auth.locator("#auth-pass").press("Enter")
    expect(auth.get_by_role("alert")).to_contain_text("بيانات الدخول")
    expect(auth.locator("#auth-email")).to_have_value("demo@example.com")
    no_overflow(auth)
    assert not auth_errors,auth_errors
    for width,height in [(320,720),(390,844),(1440,1000)]:
        page=browser.new_page(viewport={"width":width,"height":height},is_mobile=width<700,has_touch=width<700)
        errors=setup(page)
        expect(page.locator(".home-intro")).to_be_visible()
        no_overflow(page)
        if width==390: page.screenshot(path="/tmp/system-mobile.png")
        if width==1440: page.screenshot(path="/tmp/system-desktop.png")
        count=len(calls)
        tab(page,"products")
        expect(page.locator("#product-list button")).to_have_count(2)
        page.locator("#product-search").fill("art-١٢")
        expect(page.locator("#product-list button")).to_have_count(1)
        page.locator("[data-stock-product]").click()
        expect(page.locator(".stock-details")).to_contain_text("30")
        page.locator("#transfer-stock").click()
        expect(page.locator("#stock-movement-form")).to_be_visible()
        page.locator("#stock-quantity").fill("2")
        page.locator("#save-stock-movement").click()
        expect(page.locator(".stock-details")).to_contain_text("22")
        page.keyboard.press("Escape")
        expect(page.get_by_role("dialog")).not_to_be_visible()
        tab(page,"customers")
        search=stable_type(page,"#customer-search","حسين")
        expect(page.locator("#customer-list button")).to_have_count(1)
        search.fill("٠٧٧٠")
        expect(page.locator("#customer-list button")).to_have_count(1)
        page.locator("[data-open-customer]").click()
        expect(page.locator("#customer-whatsapp")).to_have_attribute("href",re.compile(r"https://wa.me/9647701234567"))
        expect(page.locator("#sheet-body")).to_contain_text("4,000")
        page.locator("#pay-amount").fill("500")
        page.locator("#record-payment").click()
        expect(page.locator("#sheet-body")).to_contain_text("3,500")
        page.keyboard.press("Escape")
        tab(page,"sale")
        page.locator("#open-picker").click()
        stable_type(page,"#picker-search","art")
        expect(page.locator("#picker-list button")).to_have_count(1)
        page.locator("#picker-list button").click()
        expect(page.locator("#confirm-sale")).to_be_disabled()
        page.locator("#sale-discount").fill("")
        stable_type(page,"#sale-discount","250")
        stable_type(page,"#sale-paid","120")
        expect(page.locator("#sale-summary")).to_contain_text("880")
        page.locator("#sale-pay-all").click()
        expect(page.locator("#sale-paid")).to_have_value("1000")
        expect(page.locator("#confirm-sale")).to_be_enabled()
        page.locator("#sale-pay-none").click()
        expect(page.locator("#confirm-sale")).to_be_disabled()
        page.locator("#open-customer-picker").click()
        stable_type(page,"#cust-picker-search","حسين")
        page.locator("[data-pick-customer]").click()
        expect(page.locator("#confirm-sale")).to_be_enabled()
        if width==390: page.screenshot(path="/tmp/system-sale.png")
        page.locator("#sale-pay-all").click()
        page.locator("#confirm-sale").click()
        expect(page.locator("#sale-saved")).to_be_visible()
        request=page.evaluate("window.__requests.find(([name])=>name==='save_inventory_sale')[1]")
        assert request["p_paid"]==1000 and request["p_discount"]==250 and request["p_items"]==[{"product_id":"p1","units":1}],request
        assert len(calls)==count
        tab(page,"reports")
        expect(page.locator("#trend-chart")).to_be_visible()
        page.wait_for_function("window.Chart != null")
        assert len(calls)==count+1
        page.locator("#open-invoices").click()
        stable_type(page,"#invoice-search","احمد")
        expect(page.locator("#invoice-results [data-view-sale]").first).to_be_visible()
        page.locator("#invoice-results [data-view-sale]").last.click()
        expect(page.get_by_role("dialog")).to_be_visible()
        no_overflow(page)
        assert not errors,errors
        print(f"PASS {width} px: inventory transfer, customer payment/WhatsApp, stable typing, checkout, and reports",flush=True)
        page.close()
