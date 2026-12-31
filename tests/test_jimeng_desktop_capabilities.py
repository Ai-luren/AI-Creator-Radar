import unittest
from scripts.product_update_parsers import parse_product_surface

class JimengDesktopCapabilities(unittest.TestCase):
    def test_manual_exposes_desktop_capabilities_without_inventing_date(self):
        source={"id":"jimeng-desktop-capabilities","url":"https://jimeng.jianying.com/tutorials/desktop-manual"}
        html="<h4>2.1 Browser Use（操作浏览器）</h4><h4>2.6 After Effects 应用连接器</h4><h4>2.9 Computer Use（操作电脑）</h4><h5>2.9.1 开启操作电脑权限</h5>"
        rows=list(parse_product_surface(html,source).values())
        self.assertEqual(len(rows),3)
        self.assertTrue(any("Computer Use" in r["featureName"] for r in rows))
        self.assertTrue(all(r["claimType"]=="first-party-product-surface" and "publisherCalendarDay" not in r for r in rows))

    def test_menu_and_permission_steps_are_not_new_features(self):
        source={"id":"jimeng-desktop-capabilities","url":"https://jimeng.jianying.com/tutorials/desktop-manual"}
        with self.assertRaises(ValueError):
            parse_product_surface("<h5>2.9.1 开启操作电脑权限</h5><h4>安装与首次启动</h4>",source)

if __name__=="__main__":
    unittest.main()
