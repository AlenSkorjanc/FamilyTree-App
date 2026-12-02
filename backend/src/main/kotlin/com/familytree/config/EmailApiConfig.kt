package com.familytree.config

import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.http.client.JdkClientHttpRequestFactory
import org.springframework.web.client.RestClient
import java.net.http.HttpClient

@Configuration
class EmailApiConfig {
    @Bean
    fun emailRestClient(builder: RestClient.Builder, properties: AccountMailProperties): RestClient {
        val client = HttpClient.newBuilder()
            .connectTimeout(properties.timeout)
            .followRedirects(HttpClient.Redirect.NEVER)
            .build()
        val factory = JdkClientHttpRequestFactory(client)
        factory.setReadTimeout(properties.timeout)
        return builder.requestFactory(factory).build()
    }
}
