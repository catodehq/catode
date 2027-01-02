import groovy.json.JsonSlurper

plugins {
    id("com.android.application")
}

// One version for the whole repository: the root package.json has it.
val catodeVersion = (JsonSlurper().parse(rootDir.resolve("../../package.json")) as Map<*, *>)["version"] as String
val versionParts = catodeVersion.split(".").map { it.toInt() }

// The page the Electron renderer shows, built by `npm run build --workspace=@catode/plugin-renderer`.
val rendererPage = rootDir.resolve("../plugin-renderer/dist/renderer")

abstract class CopyRendererPage : DefaultTask() {
    @get:InputDirectory
    abstract val page: DirectoryProperty

    @get:OutputDirectory
    abstract val assets: DirectoryProperty

    @get:Inject
    abstract val files: FileSystemOperations

    @TaskAction
    fun copy() {
        check(page.file("index.html").get().asFile.isFile) {
            "The renderer page is not built: run `npm run build --workspace=@catode/plugin-renderer` first."
        }
        files.sync {
            from(page) { exclude("**/*.map") }
            into(assets.dir("renderer"))
        }
    }
}

androidComponents {
    onVariants { variant ->
        val copy = tasks.register<CopyRendererPage>("copy${variant.name.replaceFirstChar(Char::uppercase)}RendererPage") {
            page.set(rendererPage)
        }
        variant.sources.assets?.addGeneratedSourceDirectory(copy, CopyRendererPage::assets)
    }
}

android {
    namespace = "dev.catode.renderer"
    compileSdk = 35

    defaultConfig {
        applicationId = "dev.catode.renderer"
        minSdk = 29
        targetSdk = 35
        versionName = catodeVersion
        versionCode = versionParts[0] * 10000 + versionParts[1] * 100 + versionParts[2]
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

dependencies {
    implementation("androidx.webkit:webkit:1.18.0")
    testImplementation("junit:junit:4.13.2")
    // android.jar has org.json only as stubs that throw.
    testImplementation("org.json:json:20250517")
}
