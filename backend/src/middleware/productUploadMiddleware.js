
const multer = require("multer");

const allowedMimeTypes = new Set([
    "image/jpeg",
    "image/png",
    "image/webp",
    "image/gif"
]);

const upload = multer({
    storage: multer.memoryStorage(),

    limits: {
        fileSize: 5 * 1024 * 1024, // 5 MB
        files: 1
    },

    fileFilter: (req, file, callback) => {
        if (!allowedMimeTypes.has(file.mimetype)) {
            return callback(
                new Error(
                    "Only JPEG, PNG, WebP and GIF images are allowed."
                )
            );
        }

        callback(null, true);
    }
});

const uploadProductImage = (req, res, next) => {
    console.info("[PRODUCT UPLOAD] Incoming request:", {
        method: req.method,
        url: req.originalUrl,
        contentType: req.get("content-type") || "unknown",
        sessionCookiePresent: Boolean(
            req.cookies?.dicss_session ||
            req.cookies?.dicss_admin_token
        )
    });

    upload.single("product_image")(req, res, error => {
        if (error) {
            console.error("[PRODUCT UPLOAD] Multer error:", error.message);

            if (error instanceof multer.MulterError) {
                if (error.code === "LIMIT_FILE_SIZE") {
                    return res.status(413).json({
                        success: false,
                        message: "Image is too large. Maximum allowed size is 5 MB."
                    });
                }

                if (error.code === "LIMIT_FILE_COUNT") {
                    return res.status(400).json({
                        success: false,
                        message: "Only one product image can be uploaded."
                    });
                }

                return res.status(400).json({
                    success: false,
                    message: error.message
                });
            }

            return res.status(400).json({
                success: false,
                message:
                    error.message ||
                    "Unable to process the uploaded image."
            });
        }

        if (!req.file) {
            console.warn(
                "[PRODUCT UPLOAD] No product_image file received."
            );

            return next();
        }

        console.info("[PRODUCT UPLOAD] Image received successfully:", {
            fieldName: req.file.fieldname,
            originalName: req.file.originalname,
            mimetype: req.file.mimetype,
            size: req.file.size
        });

        next();
    });
};

module.exports = { uploadProductImage };
