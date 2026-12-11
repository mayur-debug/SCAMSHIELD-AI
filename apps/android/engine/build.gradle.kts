plugins { kotlin("jvm"); kotlin("plugin.serialization") }
kotlin {
    jvmToolchain(21)
    compilerOptions.jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17)
}
tasks.withType<JavaCompile>().configureEach { options.release.set(17) }
dependencies {
    implementation("org.jetbrains.kotlinx:kotlinx-serialization-json:1.9.0")
    testImplementation("junit:junit:4.13.2")
    testImplementation("com.ibm.icu:icu4j:78.1")
}
sourceSets {
    main { resources.srcDir("../../../resources") }
    test { resources.srcDir("../../../resources") }
}
tasks.test { useJUnit() }
