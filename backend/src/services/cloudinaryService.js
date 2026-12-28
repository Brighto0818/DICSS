
const { cloudinary, isConfigured } = require("../config/cloudinary");

const uploadProductImageToCloudinary = file => {
    return new Promise((resolve, reject) => {
        if (!file || !file.buffer) {
            return reject(new Error("No valid image file was provided."));
        }

        if (!isConfigured) {
            return reject(new Error("Cloudinary is not configured on the backend. Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET in Render environment variables."));
        }

        const stream = cloudinary.uploader.upload_stream(
            {
                folder: "dicss/products",
                resource_type: "image",
                allowed_formats: ["jpg", "jpeg", "png", "webp", "gif"]
            },
            (error, result) => {
                if (error) return reject(error);

                resolve({
                    image_url: result.secure_url,
                    image_public_id: result.public_id
                });
            }
        );

        stream.end(file.buffer);
    });
};

const deleteProductImageFromCloudinary = async publicId => {
    if (!publicId) return null;

    return cloudinary.uploader.destroy(publicId, {
        resource_type: "image",
        invalidate: true
    });
};

module.exports = {
    uploadProductImageToCloudinary,
    deleteProductImageFromCloudinary
};
