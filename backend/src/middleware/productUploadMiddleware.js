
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
        fileSize: 5 * 1024 * 1024,
        files: 1
    },
    fileFilter: (req, file, callback) => {
        if (!allowedMimeTypes.has(file.mimetype)) {
            return callback(
                new Error("Only JPEG, PNG, WebP and GIF images are allowed.")
            );
        }

        callback(null, true);
    }
});

const uploadProductImage = (req, res, next) => {
    upload.single("product_image")(req, res, error => {
        if (!error) {
            if (req.file) {
                console.info("[PRODUCT UPLOAD] Multer received product_image:", {
                    mimetype: req.file.mimetype,
                    size: req.file.size
                });
            } else if (req.is("multipart/form-data")) {
                console.warn("[PRODUCT UPLOAD] Multipart request reached the backend without product_image.");
            }
            return next();
        }

        if (error instanceof multer.MulterError) {
            if (error.code === "LIMIT_FILE_SIZE") {
                return res.status(413).json({
                    success: false,
                    message: "Image is too large. Maximum allowed size is 5 MB."
                });
            }

            return res.status(400).json({
                success: false,
                message: error.message
            });
        }

        return res.status(400).json({
            success: false,
            message: error.message || "Unable to process the uploaded image."
        });
    });
};

module.exports = { uploadProductImage };
