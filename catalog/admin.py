from django.contrib import admin;
from django.utils.html import format_html;

from .models import Category, CarBrand, Product, Order


@admin.register(Category)
class CategoryAdmin(admin.ModelAdmin):
    list_display = ("id", "name", "product_count")
    search_fields = ("name", "description")
    ordering = ("name",)

    @admin.display(description="Товарлар саны")
    def product_count(self, obj):
        if hasattr(obj, "products"):
            return obj.products.count()
        return obj.product_set.count()


@admin.register(CarBrand)
class CarBrandAdmin(admin.ModelAdmin):
    list_display = ("id", "name", "product_count")
    search_fields = ("name",)
    ordering = ("name",)

    @admin.display(description="Товарлар саны")
    def product_count(self, obj):
        if hasattr(obj, "products"):
            return obj.products.count()
        return obj.product_set.count()


@admin.register(Product)
class ProductAdmin(admin.ModelAdmin):
    list_display = (
        "id",
        "preview_image",
        "name",
        "category",
        "brand",
        "price",
        "stock",
        "rating",
        "is_available",
    )
    list_editable = ("price", "stock", "rating")
    list_filter = (
        "category",
        "brand",
        "stock",
        "rating",
        "created_at",
    )
    search_fields = (
        "name",
        "description",
        "category__name",
        "brand__name",
        "id",
    )
    autocomplete_fields = ("category", "brand")
    readonly_fields = ("created_at", "updated_at", "preview_image")
    list_per_page = 25
    ordering = ("-created_at",)

    fieldsets = (
        ("Негизги маалымат", {
            "fields": (
                "name",
                "category",
                "brand",
                "price",
                "stock",
                "rating",
            )
        }),
        ("Медиа жана сүрөттөлүш", {
            "fields": ("image", "preview_image", "description")
        }),
        ("Системалык маалымат", {
            "classes": ("collapse",),
            "fields": ("created_at", "updated_at"),
        }),
    )

    @admin.display(description="Сүрөт", ordering="image")
    def preview_image(self, obj):
        if not obj.image:
            return "-"
        image_url = getattr(obj.image, "url", obj.image)
        return format_html('<img src="{}" style="width:65px;height:65px;object-fit:cover;" />', image_url)

    @admin.display(boolean=True, description="Сатууга даяр")
    def is_available(self, obj):
        return obj.stock > 0


@admin.register(Order)
class OrderAdmin(admin.ModelAdmin):
    list_display = (
        "id",
        "customer_name",
        "phone",
        "total_amount",
        "status",
        "created_at",
    )
    list_editable = ("status",)
    list_filter = (
        "status",
        "created_at",
    )
    search_fields = (
        "customer_name",
        "phone",
        "address",
        "id",
    )
    autocomplete_fields = ("products",)
    filter_horizontal = ("products",)
    readonly_fields = ("total_amount", "created_at")
    list_per_page = 30
    ordering = ("-created_at",)

    fieldsets = (
        ("Кардардын маалыматы", {
            "fields": ("customer_name", "phone", "address")
        }),
        ("Заказ", {
            "fields": ("products", "total_amount", "status")
        }),
        ("Системалык маалымат", {
            "classes": ("collapse",),
            "fields": ("created_at",),
        }),
    )
