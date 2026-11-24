import urllib.request
import json

BASE = 'http://localhost:5000/api/v1'

def req(path, method='GET', body=None, headers=None):
    url = f"{BASE}{path}"
    h = {'Content-Type': 'application/json', 'x-cart-id': 'e2e_test_cart'}
    if headers:
        h.update(headers)
    data = json.dumps(body).encode('utf-8') if body else None
    request = urllib.request.Request(url, data=data, headers=h, method=method)
    with urllib.request.urlopen(request) as res:
        return json.loads(res.read().decode('utf-8'))

print("=== STARTING COMPREHENSIVE E2E VERIFICATION ===")

# 1. Catalog & Guest Browsing
cats = req('/categories')
assert cats['success'] and len(cats['data']) >= 4, "Categories failed"
print("✓ Categories loaded:", [c['name'] for c in cats['data']])

prods = req('/products?sort=featured&limit=8')
assert prods['success'] and len(prods['data']) == 8, "Products listing failed"
print("✓ Catalog products loaded: 8 of", prods['totalCount'])

first_prod = prods['data'][0]
detail = req(f"/products/{first_prod['slug']}")
assert detail['success'] and detail['data']['name'] == first_prod['name'], "PDP failed"
print("✓ Product Detail Page verified for:", detail['data']['name'])
print("  - Brand:", detail['data']['brand'], "Price: Rs.", detail['data']['price'])
print("  - Description length:", len(detail['data']['description']))
print("  - Uses items:", len(detail['data']['uses']))

delivery = req(f"/products/{first_prod['id']}/delivery?pincode=560001")
assert delivery['success'] and delivery['data']['serviceable'], "Delivery check failed"
print("✓ Delivery check for 560001: Expected", delivery['data']['expectedDeliveryDate'], "COD available:", delivery['data']['codAvailable'])

# 2. Cart Operations
cart_add = req('/cart/items', method='POST', body={'productId': first_prod['id'], 'quantity': 2})
assert cart_add['success'] and cart_add['data']['items'][0]['quantity'] == 2, "Cart add failed"
print("✓ Cart updated: Subtotal = Rs.", cart_add['data']['subtotal'])

coupon_apply = req('/coupons/apply', method='POST', body={'code': 'WELCOME50', 'cartSubtotal': cart_add['data']['subtotal']})
assert coupon_apply['success'] and coupon_apply['data']['discount'] == 50, "Coupon failed"
print("✓ Coupon WELCOME50 applied: Saved Rs.", coupon_apply['data']['discount'])

# 3. Auth with mock OTP
otp_req = req('/auth/otp/request', method='POST', body={'mobile': '9876543210'})
assert otp_req['success'], "OTP request failed"
print("✓ OTP request successful. Mock code:", otp_req.get('devOtp'))

auth_res = req('/auth/otp/verify', method='POST', body={'mobile': '9876543210', 'otp': '123456', 'guestCartId': 'e2e_test_cart'})
assert auth_res['success'] and auth_res['data']['user']['mobile'].endswith('9876543210'), "Auth verify failed"
user = auth_res['data']['user']
token = auth_res['data']['token']
print("✓ Customer logged in:", user['name'], "(ID:", user['id'], ")")

# 4. Order Creation (COD)
order_payload = {
    'items': [{'productId': first_prod['id'], 'quantity': 2}],
    'paymentMethod': 'Cash on delivery',
    'couponCode': 'WELCOME50'
}
order_res = req('/orders', method='POST', body=order_payload, headers={'x-user-id': user['id']})
assert order_res['success'], "Order placement failed"
order = order_res['data']
print("✓ Order placed:", order['orderNumber'], "Total: Rs.", order['total'], "Payment:", order['paymentMethod'], "COD Fee: Rs.", order['codFee'])
print("  - Courier assigned:", order['courier'], "AWB:", order['awbNumber'])
print("  - Initial status:", order['status'], "Timeline steps:", len(order['timeline']))

# 5. Live Tracking Advance
advance_res = req(f"/orders/{order['id']}/advance-status", method='POST')
assert advance_res['success'], "Advance failed"
print("✓ Order timeline advanced to:", advance_res['data']['status'])

# 6. Invoice
invoice_res = req(f"/orders/{order['id']}/invoice")
assert invoice_res['success'] and invoice_res['data']['invoiceNumber'], "Invoice failed"
print("✓ GST Tax Invoice generated:", invoice_res['data']['invoiceNumber'], "GSTIN:", invoice_res['data']['seller']['gstin'])

# 7. Admin Analytics
analytics = req('/admin/analytics')
assert analytics['success'], "Analytics failed"
print("✓ Admin Analytics verified: Revenue = Rs.", analytics['data']['overview']['revenue']['amount'], "Orders =", analytics['data']['overview']['orders']['count'])

# 8. Admin Rating Override (Wireframe A5)
rating_override = req(f"/admin/products/{first_prod['id']}/rating", method='PATCH', body={
    'newRating': 5,
    'reviewMessage': 'Clinically validated glycemic response during multi-center observational study.',
    'dummyUserName': 'Dr. K. S. Iyengar',
    'labelShown': 'MedStore team review',
    'internalReason': 'Annual pharmaceutical board rating validation'
})
assert rating_override['success'], "Rating override failed"
print("✓ Admin Rating Override verified! New rating:", rating_override['data']['rating'], "Reviews count:", rating_override['data']['reviewCount'])

# 9. Audit Logs
audit_logs = req('/admin/audit-logs')
assert audit_logs['success'] and len(audit_logs['data']) > 0, "Audit logs failed"
print("✓ Audit log entries recorded:", len(audit_logs['data']), "Latest action:", audit_logs['data'][0]['action'])

print("\n=== ALL E2E INTEGRATION CHECKS PASSED PERFECTLY! ===")
